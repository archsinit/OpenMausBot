import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { isOutboundTool } from "../../shared/outbound.ts";
import { PHONE_TOOL_NAMES } from "../../shared/phone-apps.ts";
import { flushDecisionLog, readDecisions } from "../decision-log.ts";
import { PHONE_AUTOMATION_DISABLED } from "../phone-automation.ts";
import type { BotRecord } from "../store.ts";
import { removeTempDir } from "../testing/cleanup.ts";
import { createPhoneHost } from "./host.ts";
import { PhoneJobs } from "./jobs.ts";
import { PhoneRegistry } from "./registry.ts";
import { phoneRpc, type PhoneRpcDeps } from "./rpc.ts";

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => { for (const cleanup of cleanups.splice(0)) await cleanup(); });
const call = (name: string) => ({ method: "tools/call", params: { name, arguments: { phone: "Work Pixel", id: "private-event", text: "Never send", to: "Mom" } } });
const refused = { isError: true, content: [{ type: "text", text: PHONE_AUTOMATION_DISABLED }], structuredContent: { code: "refused", error: PHONE_AUTOMATION_DISABLED } };

function callbacks() {
  const unexpected = () => { throw new Error("retired RPC invoked a callback"); };
  return {
    assertActive: vi.fn(unexpected), authorize: vi.fn(unexpected), phone: vi.fn(unexpected),
    run: vi.fn(unexpected), onWrite: vi.fn(unexpected),
  } satisfies PhoneRpcDeps;
}

describe("retired phone RPC", () => {
  it("lists no tools or instructions without consulting authorization or phone data", async () => {
    const deps = callbacks();
    expect(await phoneRpc({ method: "tools/list" }, deps)).toEqual({ tools: [], instructions: "" });
    for (const callback of Object.values(deps)) expect(callback).not.toHaveBeenCalled();
  });

  it.each([...PHONE_TOOL_NAMES, "unknown"])("refuses %s without callbacks, jobs or activity", async name => {
    const deps = callbacks();
    expect(await phoneRpc(call(name), deps)).toEqual(refused);
    for (const callback of Object.values(deps)) expect(callback).not.toHaveBeenCalled();
  });

  it.each([null, undefined, {}, { method: "unsupported" }, { method: "tools/call", params: null }])("fails closed on malformed or unsupported requests (%j)", async request => {
    const deps = callbacks();
    expect(await phoneRpc(request, deps)).toEqual(refused);
    for (const callback of Object.values(deps)) expect(callback).not.toHaveBeenCalled();
  });

  it("preserves outbound classification independently of retirement", () => {
    expect(PHONE_TOOL_NAMES.filter(name => isOutboundTool(name))).toEqual(["PHONE_RESPOND_TO_INVITE", "PHONE_SEND_MESSAGE", "PHONE_SEND_WHATSAPP"]);
  });
});

describe("retired phone host", () => {
  it.each([
    { name: "default", grants: undefined, owner: "owner", room: false },
    { name: "chief", grants: { calendar: "write", messages: "write" }, owner: "owner", room: false },
    { name: "read-only", grants: { calendar: "read", messages: "read" }, owner: "owner", room: false },
    { name: "no grants", grants: {}, owner: "owner", room: false },
    { name: "guest", grants: undefined, owner: null, room: false },
    { name: "other owner", grants: undefined, owner: "someone-else", room: false },
    { name: "room", grants: undefined, owner: "owner", room: true },
  ])("keeps $name records without mounts, instructions, jobs or activity", async scenario => {
    const dir = mkdtempSync(join(tmpdir(), "omb-phone-rpc-"));
    const path = join(dir, "phones.json");
    let now = 1_800_000_000_000;
    const registry = new PhoneRegistry(path, () => now);
    const jobs = new PhoneJobs();
    cleanups.push(async () => { jobs.close(); await flushDecisionLog(dir); await removeTempDir(dir); });
    registry.register("session:iphone", "owner", { installId: "install-iphone", name: "Owner iPhone", platform: "ios", appVersion: "1.6.0", timeZone: "UTC", capabilities: { calendar: "full", messages: "send" } });
    registry.register("companion:pixel", "someone-else", { installId: "install-pixel", name: "Work Pixel", platform: "android", appVersion: "1.6.0", timeZone: "UTC", capabilities: { contacts: "full", location: "when_in_use" } });
    const before = readFileSync(path, "utf8");
    const records = structuredClone(registry.list(null, () => false));
    const bot = { id: "helper", name: scenario.name, chiefOfStaff: scenario.name === "chief", phoneApps: scenario.grants } as BotRecord;
    const appendMessage = vi.fn();
    const lookup = vi.fn(() => bot);
    const owner = vi.fn(() => scenario.owner);
    const active = vi.fn(() => true);
    const request = vi.spyOn(jobs, "request");
    const host = createPhoneHost({ registry, jobs, dataDir: dir, bot: lookup, turnOwner: owner, inRoom: () => scenario.room, appendMessage, active });
    const mint = vi.fn(() => "legacy-token");
    expect(host.mounts(bot, scenario.owner)).toBe(false);
    expect(host.integration(bot, scenario.owner, mint, "http://127.0.0.1:1")).toBeNull();
    expect(mint).not.toHaveBeenCalled();
    expect(host.prompt(bot, scenario.owner)).toBe("");
    expect(host.withheld(bot, scenario.owner)).toBe("");
    for (const place of ["phone", "computer", "unattended"] as const) expect(host.parts(bot, scenario.owner, place).map(part => part.text)).toEqual(["", ""]);
    expect(host.toolListing()).toBeNull();
    const assertActive = vi.fn();
    const turn = { botId: bot.id, threadId: "thread", generation: "legacy-generation" };
    expect(await host.handle({ method: "tools/list" }, turn, assertActive)).toEqual({ tools: [], instructions: "" });
    for (const name of PHONE_TOOL_NAMES) expect(await host.handle(call(name), turn, assertActive)).toEqual(refused);
    expect(registry.list(null, () => false)).toEqual(records);
    now += 61_000;
    expect(await host.handle(call("PHONE_LIST_EVENTS"), turn, assertActive)).toEqual(refused);
    expect(readFileSync(path, "utf8")).toBe(before);
    for (const callback of [lookup, owner, active, assertActive, request, appendMessage]) expect(callback).not.toHaveBeenCalled();
    expect(jobs.busy("session:iphone")).toBe(false);
    expect(jobs.busy("companion:pixel")).toBe(false);
    await flushDecisionLog(dir);
    expect(readDecisions(dir, 200)).toEqual([]);
    const reloaded = new PhoneRegistry(path, () => now);
    expect(reloaded.get("session:iphone")?.registration.name).toBe("Owner iPhone");
    expect(reloaded.get("companion:pixel")?.owner).toBe("someone-else");
  });
});
