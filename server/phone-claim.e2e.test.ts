import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocket } from "ws";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { PHONE_MCP_SERVER } from "../shared/phone-apps.ts";
import { PHONE_AUTOMATION_DISABLED } from "./phone-automation.ts";
import { freePortBlock } from "./testing/ports.ts";
import { removeTempDir, waitForExit } from "./testing/cleanup.ts";
import { fakePhone, usbPhoneLine } from "./testing/fake-phone.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const KEY = "isolated-disabled-phone-claim-capability";
const USB_PHONE = "SYNTHETIC_PHONE1";
let child: ChildProcess;
let fixtureHome = "";
let base = "";
let dumpFile = "";
let finishFile = "";
let stderr = "";
let phone: ReturnType<typeof fakePhone>;
const bots: string[] = [];
const rooms: string[] = [];
const request = (method: string, path: string, body?: unknown, token?: string) => fetch(base + path, {
  method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(5_000),
});
const api = async (method: string, path: string, body?: unknown) => {
  const response = await request(method, path, body);
  const result = await response.json() as any;
  expect(response.ok, `${method} ${path}: ${JSON.stringify(result)}`).toBe(true);
  return result;
};
async function until<T>(read: () => T | Promise<T>, accept: (value: T) => boolean): Promise<T> {
  const end = Date.now() + 20_000;
  for (;;) {
    const value = await read();
    if (accept(value)) return value;
    if (Date.now() >= end) throw new Error(`Fixture wait expired: ${JSON.stringify(value)}\n${stderr}`);
    await new Promise(r => setTimeout(r, 40));
  }
}
const idle = (botId: string) => until(() => api("GET", "/api/bots?messages=0"), s => !s.bots.find((b: any) => b.id === botId)?.busy);
const busy = (botId: string) => until(() => api("GET", "/api/bots?messages=0"), s => s.bots.find((b: any) => b.id === botId)?.busy === true);
const launch = async (path: string, text: string) => {
  rmSync(dumpFile, { force: true });
  await api("POST", path, { text });
  const seen = await until<{ mcpConfig: { mcpServers: Record<string, unknown> } } | null>(() => {
    if (!existsSync(dumpFile)) return null;
    try { return JSON.parse(readFileSync(dumpFile, "utf8")); } catch { return null; }
  }, Boolean);
  if (!seen) throw new Error("Fake engine did not record its launch");
  expect(seen.mcpConfig?.mcpServers).toBeTruthy();
  expect(seen.mcpConfig.mcpServers.phone).toBeUndefined();
  expect(seen.mcpConfig.mcpServers[PHONE_MCP_SERVER]).toBeUndefined();
  expect(JSON.stringify(seen.mcpConfig)).not.toContain("OMB_PHONE_TOKEN");
};
const makeBot = async (name: string) => {
  const { bot } = await api("POST", "/api/bots", { name });
  bots.push(bot.id);
  return bot;
};
const mint = async (botId: string, threadId: string, kind = "phone") => {
  const response = await fetch(base + "/api/testing/internal-capability", {
    method: "POST", headers: { "content-type": "application/json", "x-openmausbot-test-capability": KEY },
    body: JSON.stringify({ botId, threadId, kind }), signal: AbortSignal.timeout(5_000),
  });
  expect(response.status).toBe(201);
  return (await response.json() as { token: string }).token;
};
const claim = (token?: string, query = "") => request("POST", "/api/internal/phone/claim" + query, {}, token);
const disabled = async (token: string) => {
  const response = await claim(token);
  expect(response.status).toBe(403);
  expect(await response.json()).toEqual({ error: PHONE_AUTOMATION_DISABLED });
};

beforeAll(async () => {
  fixtureHome = mkdtempSync(join(tmpdir(), "omb-phone-claim-"));
  dumpFile = join(fixtureHome, "dump.json");
  finishFile = join(fixtureHome, "finish");
  const data = join(fixtureHome, "data");
  const ui = join(fixtureHome, "static");
  mkdirSync(data); mkdirSync(join(ui, "assets"), { recursive: true });
  writeFileSync(join(ui, "index.html"), "<title>Phone claim</title>");
  writeFileSync(join(ui, "assets", "test.css"), "body{}");
  writeFileSync(join(data, "config.json"), JSON.stringify({ features: { usbPhoneTakeover: true }, instances: { claude: {
    driver: "claudeAgent", config: { cli: join(ROOT, "server/testing/fake-claude-cli.ts") },
    environment: { FAKE_CLAUDE_MODE: "slow", FAKE_CLAUDE_DUMP: dumpFile, FAKE_CLAUDE_SLOW_FINISH_GATE: finishFile },
  } } }));
  phone = fakePhone({ devices: usbPhoneLine(USB_PHONE), under: fixtureHome });
  const port = await freePortBlock([0, 1]);
  base = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, [join(ROOT, "server/index.ts")], {
    cwd: ROOT, env: {
      PATH: process.env.PATH, HOME: fixtureHome, USERPROFILE: fixtureHome, OMB_DATA_DIR: data,
      APPDATA: join(fixtureHome, "appdata"), LOCALAPPDATA: join(fixtureHome, "localappdata"),
      TEMP: fixtureHome, TMP: fixtureHome, TMPDIR: fixtureHome,
      OMB_PORT: String(port), OMB_WEBHOOK_PORT: String(port + 1), OMB_STATIC_DIR: ui, OMB_ADB_PATH: phone.adbPath,
      OMB_TEST_INTERNAL_CAPABILITY_KEY: KEY,
    }, stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout!.on("data", () => {});
  child.stderr!.on("data", c => { stderr += c; });
  await until(async () => {
    if (child.exitCode !== null) throw new Error(stderr);
    try { return (await fetch(base + "/api/health")).ok; } catch { return false; }
  }, Boolean);
});
afterAll(async () => {
  if (finishFile) writeFileSync(finishFile, "finish");
  await waitForExit(child, { signal: "SIGTERM" });
  if (fixtureHome) await removeTempDir(fixtureHome);
});
afterEach(async () => {
  writeFileSync(finishFile, "finish");
  for (const id of rooms.splice(0)) await api("POST", `/api/groups/${id}/interrupt`, {});
  for (const id of bots.splice(0)) {
    await api("POST", `/api/bots/${id}/interrupt`, {});
    await idle(id);
    await api("DELETE", `/api/bots/${id}`);
  }
  expect(phone.calls()).toEqual([]);
  expect(existsSync(join(phone.dir, "control.hex"))).toBe(false);
});

it("a persisted USB takeover flag cannot list, stream or control a connected synthetic phone", async () => {
  expect(JSON.parse(readFileSync(join(fixtureHome, "data", "config.json"), "utf8")).features.usbPhoneTakeover).toBe(true);
  expect((await request("GET", "/api/usb-phones")).status).toBe(404);
  const stream = `/api/usb-phones/${USB_PHONE}/stream`;
  expect((await request("GET", stream)).status).toBe(404);
  await new Promise<void>((resolve, reject) => {
    const socket = new WebSocket(base.replace("http:", "ws:") + stream, { origin: base, handshakeTimeout: 5_000 });
    socket.once("open", () => { socket.terminate(); reject(new Error("retired phone stream opened")); });
    socket.once("unexpected-response", (_req, response) => {
      try { expect(response.statusCode).toBe(404); response.resume(); socket.terminate(); resolve(); } catch (error) { reject(error); }
    });
    socket.once("error", reject);
  });
  expect((await request("POST", stream, { type: "take" })).status).toBe(404);
});

it("phone trigger words never mount USB or paired-phone tools in direct and room turns", async () => {
  rmSync(finishFile, { force: true });
  const direct = await makeBot("Synthetic direct phone request");
  await launch(`/api/bots/${direct.id}/messages`, "open Uber on my Android phone");
  await busy(direct.id);
  const member = await makeBot("Synthetic room phone request");
  const { group } = await api("POST", "/api/groups", { name: "Synthetic phone room", memberIds: [member.id],
    setup: { bulletin: "", defaultResponder: { kind: "member", botId: member.id } } });
  rooms.push(group.id);
  await launch(`/api/groups/${group.id}/messages`, "read the screen on my mobile phone");
});

it("active stale phone capabilities are refused before claiming or waiting, without impersonation or kind bypass", async () => {
  rmSync(finishFile, { force: true });
  const first = await makeBot("Synthetic first stale caller");
  const second = await makeBot("Synthetic second stale caller");
  await launch(`/api/bots/${first.id}/messages`, "read my phone");
  await busy(first.id);
  await launch(`/api/bots/${second.id}/messages`, "read my phone");
  await busy(second.id);
  const firstToken = await mint(first.id, first.threadId);
  const secondToken = await mint(second.id, second.threadId);
  await disabled(firstToken);
  await disabled(secondToken);
  await disabled(firstToken);
  for (const id of [first.id, second.id]) {
    const bot = (await api("GET", "/api/bots?messages=50")).bots.find((b: any) => b.id === id);
    expect(bot.busy).toBe(true);
    expect(JSON.stringify(bot.messages)).not.toMatch(/waiting for.*phone|another thread is using the phone/i);
  }
  expect((await claim(firstToken, `?self=${second.id}`)).status).toBe(403);
  expect((await claim(await mint(first.id, first.threadId, "agents"))).status).toBe(403);
  expect((await claim()).status).toBe(401);
  expect((await claim("invalid-stale-token")).status).toBe(401);
  writeFileSync(finishFile, "finish");
  await idle(first.id);
  await idle(second.id);
  expect((await claim(firstToken)).status).toBe(401);
  expect((await claim(secondToken)).status).toBe(401);
}, 60_000);
