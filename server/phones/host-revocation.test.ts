import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { flushDecisionLog, readDecisions } from "../decision-log.ts";
import { PHONE_AUTOMATION_DISABLED } from "../phone-automation.ts";
import type { BotRecord } from "../store.ts";
import { removeTempDir } from "../testing/cleanup.ts";
import { createPhoneHost } from "./host.ts";
import { PhoneJobs } from "./jobs.ts";
import { PhoneRegistry, type PhoneRegistration } from "./registry.ts";

const KEY = "session:phone-1";
const TURN = { botId: "helper", threadId: "thread-1", generation: "gen-1" };
const registration: PhoneRegistration = {
  installId: "install-0001", name: "Fixture phone", platform: "ios", appVersion: "1.0.0",
  timeZone: "UTC", capabilities: { calendar: "full" },
};
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => { for (const cleanup of cleanups.splice(0)) await cleanup(); });

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), "phone-host-revocation-"));
  const registry = new PhoneRegistry(join(dir, "phones.json"));
  const jobs = new PhoneJobs();
  cleanups.push(async () => { jobs.close(); await flushDecisionLog(dir); await removeTempDir(dir); });
  registry.register(KEY, "owner", registration);
  const state = {
    bot: { id: "helper", name: "Helper", phoneApps: { calendar: "write" } } as BotRecord | null,
    owner: "owner" as string | null,
  };
  const messages: unknown[] = [];
  const host = createPhoneHost({
    registry, jobs, dataDir: dir, bot: () => state.bot, turnOwner: () => state.owner,
    inRoom: () => false, appendMessage: (_thread, message) => { messages.push(message); }, active: () => true,
  });
  const request = () => host.handle({ method: "tools/call", params: { name: "PHONE_DELETE_EVENT", arguments: { id: "event-1" } } }, TURN, () => {});
  return { dir, registry, jobs, state, messages, request, host };
}

type Fixture = ReturnType<typeof fixture>;
const changes: Array<[string, (h: Fixture) => void]> = [
  ["the bot's calendar grant is removed", h => { h.state.bot!.phoneApps = {}; }],
  ["the bot's calendar grant becomes read only", h => { h.state.bot!.phoneApps = { calendar: "read" }; }],
  ["the bot is deleted", h => { h.state.bot = null; }],
  ["the turn loses ownership", h => { h.state.owner = null; }],
  ["the turn changes owner", h => { h.state.owner = "another-owner"; }],
  ["the selected phone changes owner", h => { h.registry.register(KEY, "another-owner", registration); }],
  ["the selected phone loses Calendar", h => { h.registry.register(KEY, "owner", { ...registration, capabilities: {} }); }],
  ["the selected phone is removed", h => { h.registry.remove(KEY); }],
];

describe.each(changes)("retired phone automation when %s", (_name, revoke) => {
  it("cannot dispatch before or after the transition, and preserves the resulting phone records", async () => {
    const h = fixture();
    const request = vi.spyOn(h.jobs, "request");
    const before = readFileSync(join(h.dir, "phones.json"), "utf8");
    const refusal = { isError: true, content: [{ type: "text", text: PHONE_AUTOMATION_DISABLED }], structuredContent: { code: "refused", error: PHONE_AUTOMATION_DISABLED } };
    expect(await h.request()).toEqual(refusal);
    expect(readFileSync(join(h.dir, "phones.json"), "utf8")).toBe(before);
    revoke(h);
    const after = readFileSync(join(h.dir, "phones.json"), "utf8");
    const records = structuredClone(h.registry.list(null, () => false));
    const check = vi.fn();
    expect(await h.host.handle({ method: "tools/list" }, TURN, check)).toEqual({ tools: [], instructions: "" });
    expect(await h.request()).toEqual(refusal);
    expect(check).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
    const mint = vi.fn(() => "legacy-token");
    const bot = h.state.bot ?? { id: "helper", name: "Deleted helper" } as BotRecord;
    expect(h.host.integration(bot, h.state.owner, mint, "http://127.0.0.1:1")).toBeNull();
    expect(mint).not.toHaveBeenCalled();
    expect(h.host.mounts(bot, h.state.owner)).toBe(false);
    expect(h.host.prompt(bot, h.state.owner)).toBe("");
    expect(h.host.withheld(bot, h.state.owner)).toBe("");
    expect(h.host.parts(bot, h.state.owner, "phone").map(part => part.text)).toEqual(["", ""]);
    expect(h.host.toolListing()).toBeNull();
    expect(h.jobs.busy(KEY)).toBe(false);
    expect(await h.jobs.poll(KEY, AbortSignal.timeout(10))).toBeNull();
    expect(h.jobs.lease(KEY, "legacy-job")).toBe(false);
    expect(() => h.jobs.complete(KEY, "legacy-job", { ok: true, result: { deleted: true } })).toThrow(PHONE_AUTOMATION_DISABLED);
    expect(h.messages).toEqual([]);
    expect(h.registry.get(KEY)?.lastUsedAt ?? null).toBeNull();
    expect(h.registry.list(null, () => false)).toEqual(records);
    expect(readFileSync(join(h.dir, "phones.json"), "utf8")).toBe(after);
    const reloaded = new PhoneRegistry(join(h.dir, "phones.json"));
    expect(reloaded.list(null, () => false)).toEqual(records);
    await flushDecisionLog(h.dir);
    expect(readDecisions(h.dir, 200)).toEqual([]);
  });
});
