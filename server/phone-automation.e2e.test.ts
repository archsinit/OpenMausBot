import { existsSync, readFileSync, rmSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";

import { launchVerificationServer, type VerificationServer } from "../scripts/control-omb.ts";
import { PHONE_MCP_SERVER } from "../shared/phone-apps.ts";

let fixture: VerificationServer;
const api = async (method: string, path: string, body?: unknown, token?: string) => {
  const response = await fetch(fixture.info.url + path, {
    method, headers: { "content-type": "application/json", origin: fixture.info.url, ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(15_000),
  });
  return { status: response.status, body: await response.json() as any };
};
beforeAll(async () => { fixture = await launchVerificationServer({ FAKE_CLAUDE_MODE: "hang" }); }, 60_000);
afterAll(async () => { await fixture?.close(); });

it("retains authenticated mobile chat and records but no phone automation in preview, direct or room turns", async () => {
  const opened = await api("POST", "/api/auth/pairing", { label: "Synthetic mobile", scopes: ["admin", "client"] });
  expect(opened.status).toBe(200);
  const paired = await api("POST", "/api/auth/pair", { code: opened.body.code });
  expect(paired.status).toBe(200);
  const token = paired.body.token as string;
  expect(token).toMatch(/^omb_sess_/);
  const registered = await api("PUT", "/api/phones/self", {
    installId: "synthetic-phone-0001", name: "Synthetic connected phone", platform: "ios", appVersion: "1.6.0", timeZone: "UTC",
    capabilities: { calendar: "full", messages: "full", location: "full" },
  }, token);
  expect(registered.status).toBe(200);
  expect(registered.body.phone.online).toBe(true);
  expect((await api("PATCH", "/api/config", { features: { usbPhoneTakeover: true } })).status).toBe(200);
  const instances = (await api("GET", "/api/instances", undefined, token)).body.instances;
  expect(instances.length).toBeGreaterThan(0);
  for (const instance of instances) {
    expect(instance.capabilities.phoneMcp).toBe(false);
    expect(instance.capabilities.deviceMcp).toBe(false);
  }
  expect(instances.find((instance: { instanceId: string }) => instance.instanceId === "claude").capabilities.agentsMcp).toBe(true);
  const bot = (await api("POST", "/api/bots", {
    name: "Synthetic phone retirement", chiefOfStaff: true,
    modelSelection: { instanceId: "claude", model: "claude-sonnet-5" },
  })).body.bot;
  const preview = await api("GET", `/api/bots/${bot.id}/system-prompt`, undefined, token);
  expect(preview.status).toBe(200);
  const ids = preview.body.sections.map((part: { id: string }) => part.id);
  for (const id of ["device", "device-place", "phone-link"]) expect(ids).not.toContain(id);
  const noPhone = (text: string) => {
    expect(text).not.toMatch(/PHONE_|openmaus-skill id="phone-harness"|Synthetic connected phone|phones paired with this computer have an older app/);
  };
  noPhone(JSON.stringify(preview.body.sections));
  expect((await api("GET", "/api/connectors/tools")).body.services.phone).toBeUndefined();
  const dump = async () => {
    await expect.poll(() => existsSync(fixture.fixtureDumpPath)).toBe(true);
    const seen = JSON.parse(readFileSync(fixture.fixtureDumpPath, "utf8"));
    expect(seen.mcpConfig.mcpServers.phone).toBeUndefined();
    expect(seen.mcpConfig.mcpServers[PHONE_MCP_SERVER]).toBeUndefined();
    noPhone(seen.systemPrompt);
  };
  const idle = async () => {
    await expect.poll(async () => (await api("GET", "/api/bots?messages=0")).body.bots
      .find((row: { id: string }) => row.id === bot.id)?.busy, { timeout: 10_000 }).toBe(false);
  };
  rmSync(fixture.fixtureDumpPath, { force: true });
  expect((await api("POST", `/api/bots/${bot.id}/messages`, { text: "open Uber on my Android phone" }, token)).status).toBe(202);
  await dump();
  expect((await api("POST", `/api/bots/${bot.id}/interrupt`, {}, token)).status).toBe(200);
  await idle();
  const room = (await api("POST", "/api/groups", { name: "Synthetic mobile room", memberIds: [bot.id], setup: { bulletin: "", defaultResponder: { kind: "member", botId: bot.id } } }, token)).body.group;
  rmSync(fixture.fixtureDumpPath, { force: true });
  expect((await api("POST", `/api/groups/${room.id}/messages`, { text: "open Uber on my Android phone" }, token)).status).toBe(202);
  await dump();
  expect((await api("POST", `/api/groups/${room.id}/interrupt`, {}, token)).status).toBe(200);
  await idle();
  expect((await api("GET", "/api/phones/self", undefined, token)).body.phone.registration.name).toBe("Synthetic connected phone");
  expect(existsSync(fixture.info.dataDir + "/phones.json")).toBe(true);
  expect((await api("GET", "/api/phones/self", undefined, "omb_sess_invalid")).status).toBe(401);
}, 60_000);
