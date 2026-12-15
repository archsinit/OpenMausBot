import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { isAbsolute, join, resolve } from "node:path";
import { launchVerificationServer, runControlOmb } from "./control-omb.ts";
import { fixtureApi } from "./testing/preview-fixture.ts";

const pi = process.env.OMB_PI_FIXTURE_CLI;
assert(pi && isAbsolute(pi), "Use an absolute OMB_PI_FIXTURE_CLI path");
const before = process.argv.includes("--before");
const model = "fixture-local";
const guide = (args: object) => ({ name: "agents_workflow_guide", args });
const list = { name: "agents_trigger_info", args: { action: "list" } };
let routineId = "";
const pause = { name: "agents_trigger", get args() { return { action: "pause", trigger_id: routineId }; } };
const verify = { name: "agents_trigger_info", get args() { return { action: "list", trigger_id: routineId }; } };
const sequence = before
  ? [guide({ topic: "automations" }), guide({ topic: "tool", name: list.name }), list, guide({ topic: "tool", name: pause.name }), pause, verify]
  : [guide({ topic: "automations", action: "pause" }), list, pause, verify];
type RequestBody = { model?: string; messages?: Array<{ role?: string; content?: unknown }>; tools?: Array<{ function?: { name?: string } }> };
const requests: RequestBody[] = [];
let failure: string | undefined;
const provider = createServer(async (req, res) => {
  if (req.method !== "POST" || req.url !== "/v1/chat/completions") { res.writeHead(404).end(); return; }
  const data: Buffer[] = [];
  for await (const chunk of req) data.push(Buffer.from(chunk));
  const request = JSON.parse(Buffer.concat(data).toString("utf8")) as RequestBody;
  if (request.model !== model) { res.writeHead(422).end(); return; }
  const step = requests.length;
  requests.push(request);
  const tool = sequence[step];
  if (tool && !request.tools?.some(t => t.function?.name === tool.name)) {
    failure = `Step ${step + 1}: expected ${tool.name} to be available`;
    res.writeHead(422).end();
    return;
  }
  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
  const event = (delta: object, finish_reason: string | null) => res.write(`data: ${JSON.stringify({ id: "chatcmpl-reminder-fixture", object: "chat.completion.chunk", created: 1, model, choices: [{ index: 0, delta, finish_reason }] })}\n\n`);
  if (tool) {
    event({ role: "assistant", tool_calls: [{ index: 0, id: `call_fixture_${step}`, type: "function", function: { name: tool.name, arguments: JSON.stringify(tool.args) } }] }, null);
    event({}, "tool_calls");
  } else {
    event({ role: "assistant", content: "Paused the morning reminder." }, null);
    event({}, "stop");
  }
  res.end("data: [DONE]\n\n");
});
await new Promise<void>((done, fail) => { provider.once("error", fail); provider.listen(0, "127.0.0.1", done); });
const bound = provider.address();
assert(bound && typeof bound !== "string");
let fixture: Awaited<ReturnType<typeof launchVerificationServer>> | undefined;
try {
  const installed = process.env.OMB_PI_INSTALLED_ROOT ? resolve(process.env.OMB_PI_INSTALLED_ROOT) : undefined;
  fixture = await launchVerificationServer({}, undefined, undefined, undefined, undefined, undefined, [], undefined, installed ? join(installed, "dist") : undefined, (cfg, dataDir) => {
    cfg.instances.pi = { driver: "piAgent", config: { cli: pi, fullAuto: true } };
    const agent = join(dataDir, ".pi", "agent");
    mkdirSync(agent, { recursive: true, mode: 0o700 });
    writeFileSync(join(agent, "models.json"), JSON.stringify({ providers: { "local-fixture": {
      baseUrl: `http://127.0.0.1:${bound.port}/v1`, api: "openai-completions", apiKey: "fixture-only-no-provider-credentials", models: [{ id: model, name: "Loopback fixture", contextWindow: 128000, maxTokens: 1024, reasoning: false, input: ["text"], cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } }],
    } } }), { mode: 0o600 });
  }, installed ? { entry: join(installed, "dist-server", "index.js"), cwd: installed } : undefined);
  const origin = fixture.info.url;
  const api = fixtureApi(origin);
  const { bot } = await api("POST", "/api/bots", { name: "Prompt subject", modelSelection: { instanceId: "pi", model: `local-fixture/${model}` } });
  const { routine } = await api("POST", "/api/routines", { name: "Morning reminder", prompt: "Send a fixture-only reminder.", botId: bot.id, enabled: true, schedule: { type: "interval", everyMinutes: 60, anchorAt: Date.now() + 3600000 } });
  routineId = routine.id;
  assert(routine.enabled === true);
  await runControlOmb(["send", "--bot", bot.id, "--text", "Pause my morning reminder.", "--url", origin]);
  const wait = await runControlOmb(["wait", "--bot", bot.id, "--timeout", "35", "--url", origin]) as { status: string };
  assert.ifError(failure ? new Error(failure) : undefined);
  assert.equal(wait.status, "settled");
  assert.equal(requests.length, sequence.length + 1);
  const after = (await api("GET", "/api/routines")).routines.find((row: { id: string }) => row.id === routineId);
  assert(after && !after.enabled && after.nextRunAt == null, "The fixture reminder did not pause");
  const guideReply = requests[1]?.messages?.filter(item => item.role === "tool").map(item => JSON.stringify(item.content)).at(-1) ?? "";
  assert(before ? guideReply.includes("cron") : guideReply.includes("action=pause") && !/cron|webhook|inputSchema/.test(guideReply), "Unexpected guide response");
  const normalize = (input: string) => input.replaceAll(fixture!.info.dataDir, "<fixture>").replace(/\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/gi, "<id>");
  const bytes = (data: unknown) => Buffer.byteLength(normalize(JSON.stringify(data ?? [])));
  const sum = (take: (r: RequestBody) => unknown) => requests.reduce((total, r) => total + bytes(take(r)), 0);
  console.log(JSON.stringify({ mode: before ? "before" : "after", paused: true, providerRequests: requests.length, guideReplyBytes: Buffer.byteLength(guideReply), cumulativeMessageBytes: sum(r => r.messages), cumulativeToolBytes: sum(r => r.tools), cumulativeRequestBytes: sum(r => r) }));
} finally {
  await fixture?.close();
  await new Promise<void>(done => provider.close(() => done()));
}
