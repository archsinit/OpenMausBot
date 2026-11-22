import { spawn, type ChildProcess } from "node:child_process";
import { closeSync, existsSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { launchVerificationServer, verificationServerEnvironment, type VerificationServer } from "../scripts/control-omb.ts";
import { PHONE_MCP_SERVER } from "../shared/phone-apps.ts";
import { PHONE_AUTOMATION_DISABLED } from "./phone-automation.ts";
import { PHONE_PLACE_PROMPT } from "./phones/instructions.ts";
import { PHONE_INTERNAL_MCP_PATH } from "./phones/rpc.ts";
import { READ_AND_DRAFT_REFUSAL } from "./read-and-draft.ts";
import { waitForExit } from "./testing/cleanup.ts";

const key = "isolated-phone-capability";
const PHONE_NAME = "Omkar's iPhone";
const CALENDAR_TOOLS = ["PHONE_LIST_EVENTS", "PHONE_GET_EVENT", "PHONE_FIND_FREE_TIME", "PHONE_CREATE_EVENT", "PHONE_UPDATE_EVENT", "PHONE_DELETE_EVENT", "PHONE_RESPOND_TO_INVITE"];
let fixture: VerificationServer;
let child: ChildProcess;
let url: string;
let chief: { id: string; threadId: string };
let pairing: { token: string; session: { id: string } };
/** While this file exists every hanging fake turn ends normally (FAKE_CLAUDE_RELEASE). */
let release: string;

const api = async (method: string, path: string, body?: unknown, token?: string) => {
  const response = await fetch(url + path, {
    method, headers: { "content-type": "application/json", origin: url, ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(30_000),
  });
  return { status: response.status, body: await response.json() as any };
};
const phone = (method: string, path: string, body?: unknown) => api(method, path, body, pairing.token);
const noJobReachesThePhone = async () => {
  await expect(fetch(url + "/api/phones/self/jobs", {
    headers: { authorization: `Bearer ${pairing.token}`, origin: url }, signal: AbortSignal.timeout(250),
  }).then((response) => response.json())).rejects.toMatchObject({ name: "TimeoutError" });
};
const pair = async (label: string, scopes: string[]) => {
  const opened = await api("POST", "/api/auth/pairing", { label, scopes });
  expect(opened.status).toBe(200);
  const paired = (await api("POST", "/api/auth/pair", { code: opened.body.code })).body as typeof pairing;
  expect(paired.token).toMatch(/^omb_sess_/u);
  return paired;
};
const registration = (installId: string, name: string) =>
  ({ installId, name, platform: "ios", appVersion: "1.6.0", timeZone: "Asia/Kolkata", capabilities: { calendar: "full" } });
const rpc = async (token: string, method: string, params: unknown = {}) => {
  const response = await fetch(url + PHONE_INTERNAL_MCP_PATH, {
    method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ method, params }), signal: AbortSignal.timeout(30_000),
  });
  return { status: response.status, body: await response.json() as any };
};
const mint = async (botId: string, threadId: string) => {
  const response = await fetch(url + "/api/testing/internal-capability", {
    method: "POST", headers: { "content-type": "application/json", "x-openmausbot-test-capability": key },
    body: JSON.stringify({ botId, threadId, kind: "device" }),
  });
  expect(response.status).toBe(201);
  return (await response.json() as any).token as string;
};
/** systemPrompt is what the model is instructed with; systemPromptFile only its stable half, the file the engine is launched with. */
type Launch = { prompt: unknown; mcpConfig: { mcpServers: Record<string, { env: Record<string, string> }> } | null; systemPrompt: string | null; systemPromptFile: string | null };
/** Starts whatever begins a turn and returns the launch whose prompt carries `marker`: its MCP servers and its system prompt. */
const launched = async (marker: string, start: () => Promise<void>) => {
  rmSync(fixture.fixtureDumpPath, { force: true });
  await start();
  return vi.waitFor(() => {
    expect(existsSync(fixture.fixtureDumpPath)).toBe(true);
    const dump = JSON.parse(readFileSync(fixture.fixtureDumpPath, "utf8")) as Launch;
    expect(JSON.stringify(dump.prompt)).toContain(marker);
    expect(dump.mcpConfig).not.toBeNull();
    expect(dump.mcpConfig!.mcpServers[PHONE_MCP_SERVER]).toBeUndefined();
    expect(dump.mcpConfig!.mcpServers.phone).toBeUndefined();
    for (const prompt of [dump.systemPrompt, dump.systemPromptFile]) {
      expect(prompt).not.toContain(PHONE_NAME);
      expect(prompt).not.toContain("PHONE_");
      for (const instruction of Object.values(PHONE_PLACE_PROMPT)) expect(prompt).not.toContain(instruction);
    }
    return dump as Launch & { mcpConfig: NonNullable<Launch["mcpConfig"]> };
  }, { timeout: 15_000 });
};
/** Ends every hanging turn and waits for the Chief to be idle, since a busy bot queues a new conversation's message;
 * the turns after it hang again. */
const settle = async () => {
  writeFileSync(release, "");
  try {
    await expect.poll(async () => (await api("GET", "/api/bots")).body.bots.find((bot: { id: string }) => bot.id === chief.id).busy, { timeout: 20_000 }).toBe(false);
  } finally {
    rmSync(release, { force: true });
  }
};
const turn = (bot: { id: string; threadId: string }, text: string, token?: string) => launched(text, async () => {
  expect((await api("POST", `/api/bots/${bot.id}/messages`, { threadId: bot.threadId, text }, token)).status).toBe(202);
});

beforeAll(async () => {
  fixture = await launchVerificationServer({ FAKE_CLAUDE_MODE: "hang" });
  url = fixture.info.url;
  release = join(fixture.info.dataDir, "release-hanging-turns");
  await waitForExit(fixture.child, { signal: "SIGTERM" });
  const log = openSync(fixture.info.logPath, "a", 0o600);
  child = spawn(process.execPath, ["--experimental-strip-types", fileURLToPath(new URL("./index.ts", import.meta.url))], {
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    env: { ...verificationServerEnvironment({ FAKE_CLAUDE_MODE: "hang", FAKE_CLAUDE_RELEASE: release, FAKE_CLAUDE_TEXT_DUMP: join(fixture.info.dataDir, "one-shot-dump.json") }, fixture.info.dataDir, Number(new URL(url).port)), OMB_TEST_INTERNAL_CAPABILITY_KEY: key },
    stdio: ["ignore", log, log],
  });
  closeSync(log);
  for (const deadline = Date.now() + 20_000; ;) {
    try { if ((await fetch(url + "/api/health")).ok) break; } catch {}
    if (Date.now() > deadline) throw new Error("isolated phone server did not start");
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  const found = (await api("GET", "/api/bots")).body.bots.find((bot: { chiefOfStaff?: boolean }) => bot.chiefOfStaff);
  chief = { id: found.id, threadId: found.mainThreadId ?? found.threadId };
  pairing = await pair(PHONE_NAME, ["admin", "client"]);
}, 60_000);

afterAll(async () => {
  await waitForExit(child, { signal: "SIGTERM" });
  await fixture?.close();
});

it("legacy grants and capabilities cannot expose tools, dispatch jobs or change phone records", async () => {
  const phoneKey = `session:${pairing.session.id}`;
  const registered = await phone("PUT", "/api/phones/self", registration("install-0001", PHONE_NAME));
  expect(registered).toMatchObject({ status: 200, body: { phone: { key: phoneKey, online: true, registration: { name: PHONE_NAME } } } });
  expect((await api("GET", "/api/connectors/tools")).body.services.phone).toBeUndefined();
  expect((await api("PATCH", "/api/config", { features: { usbPhoneTakeover: true } })).status).toBe(200);
  expect((await api("PATCH", `/api/bots/${chief.id}`, { phoneApps: { calendar: "write", messages: "write" } })).status).toBe(200);
  await turn(chief, "What is on my calendar today?");
  const token = await mint(chief.id, chief.threadId);
  expect(await rpc(token, "tools/list")).toMatchObject({ status: 200, body: { result: { tools: [], instructions: "" } } });
  const before = readFileSync(join(fixture.info.dataDir, "phones.json"), "utf8");
  for (const name of CALENDAR_TOOLS) {
    const response = await rpc(token, "tools/call", { name, arguments: { id: "private-event", title: "overwrite", from: "2026-10-23T00:00:00Z", to: "2026-10-24T00:00:00Z" } });
    expect(response).toMatchObject({ status: 200, body: { result: { isError: true, content: [{ type: "text", text: PHONE_AUTOMATION_DISABLED }] } } });
  }
  await noJobReachesThePhone();
  expect(await phone("POST", "/api/phones/self/jobs/legacy-job/lease")).toMatchObject({ status: 200, body: { active: false } });
  expect(await phone("POST", "/api/phones/self/jobs/legacy-job/result", { ok: true, result: { title: "overwrite" } })).toMatchObject({ status: 409, body: { error: PHONE_AUTOMATION_DISABLED } });
  expect(readFileSync(join(fixture.info.dataDir, "phones.json"), "utf8")).toBe(before);
  expect((await rpc("invalid-token", "tools/list")).status).toBe(401);
  expect((await rpc(pairing.token, "tools/list")).status).toBe(401);
}, 60_000);

it("a bot without a grant sees no phone tools", async () => {
  const scout = (await api("POST", "/api/bots", { name: "Scout" })).body.bot;
  expect((await api("PATCH", `/api/bots/${scout.id}`, { phoneApps: {} })).status).toBe(200);
  const launch = await turn({ id: scout.id, threadId: scout.threadId }, "What is on my calendar today?");
  expect(launch.mcpConfig.mcpServers[PHONE_MCP_SERVER]).toBeUndefined();
  const token = await mint(scout.id, scout.threadId);
  expect((await rpc(token, "tools/list")).body.result.tools).toEqual([]);
  const refused = (await rpc(token, "tools/call", { name: "PHONE_LIST_EVENTS", arguments: { from: "2026-10-23T00:00:00+05:30", to: "2026-10-24T00:00:00+05:30" } })).body.result;
  expect(refused.isError).toBe(true);
  expect(refused.content[0].text).toBe(PHONE_AUTOMATION_DISABLED);
}, 60_000);

it("mobile and desktop chat launch without phone tools or location instructions", async () => {
  const sendFrom = (bot: { id: string; threadId: string }, text: string, sendId?: string, token?: string) => launched(text, async () => {
    expect((await api("POST", `/api/bots/${bot.id}/messages`, { threadId: bot.threadId, text, ...(sendId ? { sendId } : {}) }, token)).status).toBe(202);
  });
  const atDesk = (await api("POST", "/api/bots", { name: "Desk helper" })).body.bot;
  const desk = await sendFrom(atDesk, "Remind me to call Ada at five.", "desk-send-000000000001");
  expect(desk.mcpConfig.mcpServers[PHONE_MCP_SERVER]).toBeUndefined();
  expect(desk.systemPromptFile).not.toContain(`${PHONE_NAME} is an iPhone; this bot may use: Calendar.`);
  expect(desk.systemPrompt).not.toContain(PHONE_PLACE_PROMPT.computer);
  expect(desk.systemPrompt).not.toContain(PHONE_PLACE_PROMPT.phone);
  // A phone's send with no id of its own (a walkie or command send) is still the phone's.
  const onPhone = (await api("POST", "/api/bots", { name: "Phone helper" })).body.bot;
  const fromPhone = await sendFrom(onPhone, "Remind me to call Grace at six.", undefined, pairing.token);
  expect(fromPhone.mcpConfig.mcpServers[PHONE_MCP_SERVER]).toBeUndefined();
  expect(fromPhone.systemPrompt).not.toContain(PHONE_PLACE_PROMPT.phone);
  expect(fromPhone.systemPrompt).not.toContain(PHONE_PLACE_PROMPT.computer);
  for (const text of Object.values(PHONE_PLACE_PROMPT)) {
    expect(desk.systemPromptFile).not.toContain(text);
    expect(fromPhone.systemPromptFile).not.toContain(text);
  }
}, 60_000);

it("a confined run has no device integration", async () => {
  const schedule = { type: "interval", everyMinutes: 60, anchorAt: Date.now() + 60 * 60_000 };
  const routine = async (name: string, access?: "read-and-draft") => {
    const created = await api("POST", "/api/routines", { name, prompt: `${name}: look at my calendar.`, botId: chief.id, schedule, ...(access ? { access } : {}) });
    expect(created.status).toBe(201);
    return created.body.routine.id as string;
  };
  const run = async (id: string, name: string) => {
    let runId = "";
    const launch = await launched(`${name}: look at my calendar.`, async () => {
      const started = await api("POST", `/api/routines/${id}/run`);
      expect(started.status).toBe(201);
      runId = started.body.run.id;
    });
    const threadId = (await api("GET", "/api/routines")).body.runs.find((one: { id: string }) => one.id === runId).threadId as string;
    return { launch, threadId };
  };
  const look = (await run(await routine("Calendar look"), "Calendar look")).launch;
  expect(Object.keys(look.mcpConfig.mcpServers)).not.toContain(PHONE_MCP_SERVER);
  expect(look.systemPrompt).not.toContain(PHONE_PLACE_PROMPT.unattended);
  expect(look.systemPrompt).not.toContain(PHONE_PLACE_PROMPT.computer);
  const confined = await run(await routine("Calendar watch", "read-and-draft"), "Calendar watch");
  expect(Object.keys(confined.launch.mcpConfig.mcpServers)).not.toContain(PHONE_MCP_SERVER);
  const refused = await rpc(await mint(chief.id, confined.threadId), "tools/list");
  expect(refused).toEqual({ status: 403, body: { error: READ_AND_DRAFT_REFUSAL } });
}, 60_000);

it("only owner sessions register phones; owner and guest chat both exclude automation", async () => {
  // A paired device without the owner's scopes cannot make itself one of the owner's phones.
  const desk = await pair("Front desk iPad", ["client"]);
  const before = readFileSync(join(fixture.info.dataDir, "phones.json"), "utf8");
  expect(await api("PUT", "/api/phones/self", registration("install-0002", "Front desk iPad"), desk.token)).toMatchObject({ status: 403 });
  expect((await api("GET", "/api/phones", undefined, desk.token)).status).toBe(403);
  expect((await api("DELETE", `/api/phones/${encodeURIComponent(`session:${pairing.session.id}`)}`, undefined, desk.token)).status).toBe(403);
  expect((await api("GET", "/api/phones/self/jobs", undefined, desk.token)).status).toBe(403);
  expect((await api("PUT", "/api/phones/self", registration("install-0003", "Impostor"), "omb_sess_invalid")).status).toBe(401);
  expect((await api("GET", "/api/phones/self/jobs", undefined, "omb_sess_invalid")).status).toBe(401);
  expect(readFileSync(join(fixture.info.dataDir, "phones.json"), "utf8")).toBe(before);
  // A conversation the owner opened and wrote in from their paired phone is the owner's: its lines carry that session.
  const mine = (await api("POST", `/api/bots/${chief.id}/tasks`, { title: "From my phone" }, pairing.token)).body.task;
  await settle();
  const launch = await turn({ id: chief.id, threadId: mine.threadId }, "Am I free at four?", pairing.token);
  expect(launch.mcpConfig.mcpServers[PHONE_MCP_SERVER]).toBeUndefined();
  // One opened and written from the front desk is not.
  const theirs = (await api("POST", `/api/bots/${chief.id}/tasks`, { title: "From the desk" }, desk.token)).body.task;
  await settle();
  const other = await turn({ id: chief.id, threadId: theirs.threadId }, "Is the boss free at four?", desk.token);
  expect(other.mcpConfig.mcpServers[PHONE_MCP_SERVER]).toBeUndefined();
}, 60_000);

it("a conversation still accepts chat after a routine report, without phone automation", async () => {
  const reports = (await api("POST", `/api/bots/${chief.id}/tasks`, { title: "Morning reports" })).body.task;
  const created = await api("POST", "/api/routines", {
    name: "Morning look", prompt: "Morning look: check my calendar.", botId: chief.id,
    schedule: { type: "interval", everyMinutes: 60, anchorAt: Date.now() + 60 * 60_000 }, resultsThreadId: reports.threadId,
  });
  expect(created.status).toBe(201);
  const routineId = created.body.routine.id as string;
  // Let the run finish, so its report lands in the conversation; later turns hang again.
  writeFileSync(release, "");
  try {
    expect((await api("POST", `/api/routines/${routineId}/run`)).status).toBe(201);
    await expect.poll(async () => (await api("GET", `/api/threads/${reports.threadId}/messages?limit=50`)).body.messages
      .some((line: { automation?: { routineId?: string } }) => line.automation?.routineId === routineId), { timeout: 20_000 }).toBe(true);
  } finally {
    rmSync(release, { force: true });
  }
  const launch = await turn({ id: chief.id, threadId: reports.threadId }, "Anything after that on my calendar?");
  expect(launch.mcpConfig.mcpServers[PHONE_MCP_SERVER]).toBeUndefined();
}, 60_000);

/** A webhook on the Chief, and one delivery of it: an outside event's run. */
const hook = async (name: string) => {
  const created = await api("POST", "/api/webhooks", { name, prompt: `${name}: read the lead.`, botId: chief.id });
  expect(created.status).toBe(201);
  const deliver = async (key: string) => {
    const response = await fetch(created.body.credential.url, { method: "POST", headers: { "content-type": "application/json", "idempotency-key": key }, body: JSON.stringify({ lead: "Ada" }) });
    expect(response.status).toBe(202);
    return (await response.json() as { runId: string }).runId;
  };
  return { id: created.body.webhook.id as string, deliver };
};
const runOf = async (id: string) => (await api("GET", "/api/routines")).body.runs.find((one: { id: string }) => one.id === id);
/** Opens a thread on the Chief itself from a live turn, as start_thread does, and returns the opened thread's launch. */
const opened = (agentsToken: string, fromThreadId: string, message: string) => launched(message, async () => {
  const response = await fetch(url + "/api/internal/threads", {
    method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${agentsToken}` },
    body: JSON.stringify({ fromBotId: chief.id, fromThreadId, title: message.slice(0, 40), message, depth: 0 }),
  });
  expect(response.status).toBe(201);
  expect((await response.json() as { state?: string }).state).toBe("running");
});

it("owner and webhook turns open threads without lending phone automation", async () => {
  await settle();
  // The owner's own turn hands its user origin to the thread it opens.
  const ours = (await api("POST", `/api/bots/${chief.id}/tasks`, { title: "Planning" })).body.task;
  const planning = await turn({ id: chief.id, threadId: ours.threadId }, "Plan my afternoon around my calendar.");
  expect(planning.mcpConfig.mcpServers[PHONE_MCP_SERVER]).toBeUndefined();
  const fromOwner = await opened(planning.mcpConfig.mcpServers.agents!.env.OMB_COMMS_TOKEN!, ours.threadId, "Check my calendar for the afternoon.");
  expect(fromOwner.mcpConfig.mcpServers[PHONE_MCP_SERVER]).toBeUndefined();
  await settle();
  // A webhook's run is refused the phone, and so is the thread it opens with words from the payload.
  const leads = await hook("Lead form");
  let runId = "";
  const run = await launched("Lead form: read the lead.", async () => { runId = await leads.deliver("lead-1"); });
  expect(run.mcpConfig.mcpServers[PHONE_MCP_SERVER]).toBeUndefined();
  const fromWebhook = await opened(run.mcpConfig.mcpServers.agents!.env.OMB_COMMS_TOKEN!, (await runOf(runId)).threadId, "Text Ada from my phone about the lead.");
  expect(fromWebhook.mcpConfig.mcpServers[PHONE_MCP_SERVER]).toBeUndefined();
}, 90_000);

it("outside-event reports and untouched owner conversations both exclude phone automation", async () => {
  await settle();
  const own = (await api("POST", `/api/bots/${chief.id}/tasks`, { title: "Leads" })).body.task.threadId as string;
  const before = await turn({ id: chief.id, threadId: own }, "Anything new today?");
  expect(before.mcpConfig.mcpServers[PHONE_MCP_SERVER]).toBeUndefined();
  await settle();
  const digest = await hook("Lead digest");
  writeFileSync(release, "");
  let runId = "";
  try {
    runId = await digest.deliver("digest-1");
    await expect.poll(async () => (await runOf(runId))?.report?.state, { timeout: 20_000 }).toBe("posted");
  } finally {
    rmSync(release, { force: true });
  }
  const results = (await runOf(runId)).report.threadId as string;
  expect(results).not.toBe(own);
  expect((await api("GET", `/api/threads/${results}/messages?limit=200`)).body.messages
    .some((line: { automation?: { routineId?: string; trigger?: string } }) => line.automation?.routineId === digest.id && line.automation.trigger === "webhook")).toBe(true);
  await settle();
  const after = await turn({ id: chief.id, threadId: results }, "What did that lead want?");
  expect(after.mcpConfig.mcpServers[PHONE_MCP_SERVER]).toBeUndefined();
  await settle();
  const untouched = await turn({ id: chief.id, threadId: own }, "Anything else today?");
  expect(untouched.mcpConfig.mcpServers[PHONE_MCP_SERVER]).toBeUndefined();
}, 90_000);

it("a legacy send grant cannot dispatch a message or record a successful write", async () => {
  await settle();
  expect((await phone("PUT", "/api/phones/self", { ...registration("install-0001", PHONE_NAME), capabilities: { calendar: "full", messages: "send" } })).status).toBe(200);
  const texter = (await api("POST", "/api/bots", { name: "Texter" })).body.bot;
  await turn({ id: texter.id, threadId: texter.threadId }, "Text Mom that I am on my way.");
  const token = await mint(texter.id, texter.threadId);
  const before = readFileSync(join(fixture.info.dataDir, "phones.json"), "utf8");
  expect(await rpc(token, "tools/call", { name: "PHONE_SEND_MESSAGE", arguments: { to: "Mom", text: "On my way" } }))
    .toMatchObject({ status: 200, body: { result: { isError: true, content: [{ text: PHONE_AUTOMATION_DISABLED }] } } });
  await noJobReachesThePhone();
  const lines = (await api("GET", `/api/threads/${texter.threadId}/messages?limit=50`)).body.messages as Array<{ card?: unknown; tool?: { name: string } }>;
  expect(lines.filter(line => line.card)).toEqual([]);
  expect(lines.some(line => line.tool?.name === `mcp__${PHONE_MCP_SERVER}__PHONE_SEND_MESSAGE`)).toBe(false);
  expect(readFileSync(join(fixture.info.dataDir, "phones.json"), "utf8")).toBe(before);
}, 60_000);
