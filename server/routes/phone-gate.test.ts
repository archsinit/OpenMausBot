import { describe, expect, it, vi } from "vitest";

import { PHONE_AUTOMATION_DISABLED } from "../phone-automation.ts";
import { TurnResources } from "../turn-resources.ts";
import { createPhoneGate } from "./phone-gate.ts";
import { PASS } from "./table.ts";

const turn = { threadId: "synthetic-thread", generation: "1" };

describe("retired phone claim", () => {
  it.each([true, false])("refuses before body, hold wait or resource claim with retained enabled=%s", async (enabled) => {
    const resources = new TurnResources();
    const claim = vi.fn((owner: typeof turn, resource: string) => resources.claim(resource, owner));
    const wait = vi.fn(async () => "free" as const);
    const readBody = vi.fn(async () => ({ wait: true }));
    const json = vi.fn();
    const requireActive = vi.fn();
    const gate = createPhoneGate({ enabled: () => enabled, hold: { held: true, wait }, resources, claim });
    expect(await gate.internal({
      method: "POST", path: "/api/internal/phone/claim", res: {} as never, json, turn, requireActive, readBody,
      signal: new AbortController().signal,
    })).not.toBe(PASS);
    expect(json).toHaveBeenCalledWith({}, 403, { error: PHONE_AUTOMATION_DISABLED });
    expect(requireActive).toHaveBeenCalledOnce();
    expect(readBody).not.toHaveBeenCalled();
    expect(wait).not.toHaveBeenCalled();
    expect(claim).not.toHaveBeenCalled();
    expect(resources.holder("computer:phone")).toBeUndefined();
  });

  it("retains active-capability enforcement", async () => {
    const ended = new Error("turn ended");
    const touched = vi.fn(() => { throw new Error("must not execute"); });
    const gate = createPhoneGate({ enabled: touched, hold: { held: false, wait: touched }, resources: { holder: touched }, claim: touched });
    await expect(gate.internal({
      method: "POST", path: "/api/internal/phone/claim", res: {} as never, json: touched, turn,
      requireActive: () => { throw ended; }, readBody: touched, signal: new AbortController().signal,
    })).rejects.toBe(ended);
    expect(touched).not.toHaveBeenCalled();
  });

  it.each([["GET", "/api/internal/phone/claim"], ["POST", "/api/internal/phone/mcp"], ["POST", "/api/internal/computer/claim"]])("passes unrelated route %s %s through", async (method, path) => {
    const touched = vi.fn(() => { throw new Error("must not execute"); });
    const gate = createPhoneGate({ enabled: touched, hold: { held: false, wait: touched }, resources: { holder: touched }, claim: touched });
    expect(await gate.internal({ method, path, res: {} as never, json: touched, turn, requireActive: touched, readBody: touched, signal: new AbortController().signal })).toBe(PASS);
    expect(touched).not.toHaveBeenCalled();
  });
});
