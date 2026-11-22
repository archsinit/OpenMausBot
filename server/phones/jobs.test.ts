import { afterEach, describe, expect, it, vi } from "vitest";

import { PHONE_AUTOMATION_DISABLED } from "../phone-automation.ts";
import { PHONE_POLL_MS, phoneJobOutcome, PhoneJobs } from "./jobs.ts";

afterEach(() => vi.useRealTimers());
const KEY = "synthetic-phone";
const DENIED = { ok: false, code: "denied", error: PHONE_AUTOMATION_DISABLED };

describe("retired phone jobs", () => {
  it.each([false, true])("never enqueues or nudges a request, including background=%s", async (background) => {
    vi.useFakeTimers();
    const touched = vi.fn(() => { throw new Error("must not execute"); });
    const jobs = new PhoneJobs(touched);
    for (const tool of ["PHONE_LIST_EVENTS", "PHONE_CREATE_EVENT", "execute"]) {
      expect(await jobs.request(KEY, tool, {}, { active: touched, online: touched, timeoutMs: 120_000, offlineText: "offline", background })).toEqual(DENIED);
    }
    expect(touched).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    expect(await jobs.poll(KEY, AbortSignal.abort())).toBeNull();
    expect(jobs.lease(KEY, "stale-id")).toBe(false);
    expect(() => jobs.complete(KEY, "stale-id", { ok: true, result: "untrusted result" })).toThrow(expect.objectContaining({ status: 409 }));
    expect(jobs.busy(KEY)).toBe(false);
    expect(jobs.polling(KEY)).toBe(false);
    jobs.close();
  });

  it.each(["poll", "lease", "complete"] as const)("invalidates even a pre-existing sent job at %s", async (boundary) => {
    vi.useFakeTimers();
    const resolved = vi.fn();
    const wake = vi.fn();
    const nudge = vi.fn();
    const jobs = new PhoneJobs(nudge);
    const job = {
      id: "stale-id", tool: "PHONE_LIST_EVENTS", args: {}, active: () => true, background: false, seq: 1,
      expiresAt: Date.now() + 120_000, sent: true, leased: true, nudged: true, resolve: resolved,
      timer: setTimeout(() => {}, 120_000), delivery: setTimeout(() => {}, 10_000), offline: setTimeout(() => {}, 15_000),
    };
    const queued = new Map([[job.id, job]]);
    Object.assign(jobs, { phones: new Map([[KEY, { jobs: queued, polls: 0, wake }]]) });
    expect(jobs.busy(KEY)).toBe(false);
    const stopped = new AbortController();
    const poll = boundary === "poll" ? jobs.poll(KEY, stopped.signal) : undefined;
    if (boundary === "lease") expect(jobs.lease(KEY, job.id)).toBe(false);
    if (boundary === "complete") expect(() => jobs.complete(KEY, job.id, { ok: true, result: "must not apply" })).toThrow(expect.objectContaining({ status: 409 }));
    expect(queued.size).toBe(0);
    expect(resolved).toHaveBeenCalledExactlyOnceWith(DENIED);
    expect(wake).toHaveBeenCalledTimes(poll ? 2 : 1);
    expect(nudge).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(poll ? 1 : 0);
    if (poll) {
      stopped.abort();
      expect(await poll).toBeNull();
      expect(jobs.polling(KEY)).toBe(false);
      expect(vi.getTimerCount()).toBe(0);
    }
    jobs.close();
  });

  it("keeps an idle poll pending for the normal 20 seconds and leaves no timer", async () => {
    vi.useFakeTimers();
    const jobs = new PhoneJobs();
    const settled = vi.fn();
    const poll = jobs.poll(KEY).then((job) => { settled(job); return job; });
    expect(jobs.polling(KEY)).toBe(true);
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(PHONE_POLL_MS - 1);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(await poll).toBeNull();
    expect(settled).toHaveBeenCalledExactlyOnceWith(null);
    expect(jobs.polling(KEY)).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    jobs.close();
  });

  it.each(["abort", "close", "drop", "replace"] as const)("ends an empty poll on %s without leaking timers/listeners", async (end) => {
    vi.useFakeTimers();
    const jobs = new PhoneJobs();
    const stopped = new AbortController();
    const remove = vi.spyOn(stopped.signal, "removeEventListener");
    const settled = vi.fn();
    const poll = jobs.poll(KEY, stopped.signal).then((job) => { settled(job); return job; });
    await vi.advanceTimersByTimeAsync(10);
    expect(settled).not.toHaveBeenCalled();
    let replacement: Promise<unknown> | undefined;
    if (end === "abort") stopped.abort();
    if (end === "close") jobs.close();
    if (end === "drop") jobs.drop(KEY, "Session revoked");
    if (end === "replace") replacement = jobs.poll(KEY);
    expect(await poll).toBeNull();
    expect(remove).toHaveBeenCalledWith("abort", expect.any(Function));
    if (replacement) jobs.close();
    if (replacement) expect(await replacement).toBeNull();
    expect(jobs.polling(KEY)).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    jobs.close();
  });

  it("already-aborted polls do not install a timer", async () => {
    vi.useFakeTimers();
    const jobs = new PhoneJobs();
    expect(await jobs.poll(KEY, AbortSignal.abort())).toBeNull();
    expect(jobs.polling(KEY)).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    jobs.close();
  });

  it("closed queues remain inert", async () => {
    const jobs = new PhoneJobs();
    jobs.close();
    expect(await jobs.poll(KEY)).toBeNull();
    expect(jobs.polling(KEY)).toBe(false);
  });

  it("a newer phone's outcome is accepted: an unknown code reads as none and an unknown field is stripped", () => {
    const unknownCode = phoneJobOutcome.safeParse({ ok: false, error: "Needs the new thing.", code: "something_new" });
    expect(unknownCode.success).toBe(true);
    expect(unknownCode.data).toMatchObject({ ok: false, error: "Needs the new thing." });
    expect((unknownCode.data as { code?: string }).code).toBeUndefined();
    expect(phoneJobOutcome.safeParse({ ok: false, error: "No access.", code: "denied", retryAfter: 5 }).data).toEqual({ ok: false, error: "No access.", code: "denied" });
    expect(phoneJobOutcome.safeParse({ ok: true, result: { events: [] }, elapsedMs: 40 }).data).toEqual({ ok: true, result: { events: [] } });
    expect(phoneJobOutcome.safeParse({ ok: false, error: "Plain." }).data).toEqual({ ok: false, error: "Plain." });
    expect(phoneJobOutcome.safeParse({ bad: true }).success).toBe(false);
  });
});
