import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { isAbsolute, join, resolve } from "node:path";
import { launchVerificationServer, runControlOmb } from "./control-omb.ts";
import { fixtureApi } from "./testing/preview-fixture.ts";

type Item = { role?: string; content?: unknown };
type Declaration = { function?: { name?: string; parameters?: unknown } };
type Completion = { messages?: Item[]; tools?: Declaration[]; model?: string };
const pi = process.env.OMB_PI_FIXTURE_CLI;
assert(pi && isAbsolute(pi), "Set OMB_PI_FIXTURE_CLI to the absolute path of an installed Pi binary");
const check = process.argv.includes("--check");
const MODEL = "fixture-local";
const providerRequests: Completion[] = [];
const provider = createServer(async (req, res) => {
  if (req.method !== "POST" || req.url !== "/v1/chat/completions") { res.writeHead(404).end(); return; }
  const data: Buffer[] = [];
  for await (const chunk of req) data.push(Buffer.from(chunk));
  const request = JSON.parse(Buffer.concat(data).toString("utf8")) as Completion;
  if (request.model !== MODEL) { res.writeHead(422).end(); return; }
  providerRequests.push(request);
  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
  const event = (delta: object, finish_reason: string | null) => res.write(`data: ${JSON.stringify({ id: "chatcmpl-omb-local-fixture", object: "chat.completion.chunk", created: 1, model: MODEL, choices: [{ index: 0, delta, finish_reason }] })}\n\n`);
  if (check && providerRequests.length === 1) {
    event({ role: "assistant", tool_calls: [{ index: 0, id: "call_fixture_guide", type: "function", function: { name: "agents_workflow_guide", arguments: JSON.stringify({ topic: "tool", name: "agents_trigger" }) } }] }, null);
    event({}, "tool_calls");
  } else {
    event({ role: "assistant", content: "Hi from the local fixture." }, null);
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
      baseUrl: `http://127.0.0.1:${bound.port}/v1`, api: "openai-completions", apiKey: "fixture-only-no-provider-credentials", models: [{ id: MODEL, name: "Loopback fixture", contextWindow: 128000, maxTokens: 1024, reasoning: false, input: ["text"], cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } }],
    } } }), { mode: 0o600 });
  }, installed ? { entry: join(installed, "dist-server", "index.js"), cwd: installed } : undefined);
  const origin = fixture.info.url;
  const { bot } = await fixtureApi(origin)("POST", "/api/bots", { name: "Prompt subject", modelSelection: { instanceId: "pi", model: `local-fixture/${MODEL}` } });
  await runControlOmb(["send", "--bot", bot.id, "--text", "Hi", "--url", origin]);
  const wait = await runControlOmb(["wait", "--bot", bot.id, "--timeout", "30", "--url", origin]) as { status: string };
  assert.equal(wait.status, "settled", `Fixture turn did not settle; see ${fixture.info.logPath}`);
  const first = providerRequests[0];
  assert(first?.messages?.length && first.tools?.length, `No provider request captured; see ${fixture.info.logPath}`);
  const normalize = (value: string) => value.replaceAll(fixture!.info.dataDir, "<fixture>").replace(/\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/gi, "<id>").replace(/^Current time when .*$/gm, "<clock>");
  const text = first.messages.flatMap((item) => typeof item.content === "string" ? [item.content] : Array.isArray(item.content) ? item.content.map(x => typeof x?.text === "string" ? x.text : "") : []).join("\n");
  assert(text.includes("Hi"), "Fixture message missing in captured request");
  const textBytes = Buffer.byteLength(normalize(text)) - Buffer.byteLength("Hi");
  const toolBytes = Buffer.byteLength(JSON.stringify(first.tools));
  const initialBytes = textBytes + toolBytes;
  const appToolCount = first.tools.filter(t => t.function?.name?.startsWith("agents_")).length;
  if (check) {
    const firstNames = first.tools.map(t => t.function?.name);
    assert(firstNames.includes("agents_workflow_guide") && !firstNames.includes("agents_trigger"), "Automation tool must be absent until requested");
    const second = providerRequests[1];
    assert(second?.messages?.some(m => m.role === "tool" && JSON.stringify(m.content).includes("Loaded agents_trigger") && !JSON.stringify(m.content).includes("inputSchema")), "Pi did not get the short loading receipt without a schema copy");
    const loaded = second.tools?.find(t => t.function?.name === "agents_trigger");
    const schema = loaded?.function?.parameters as { properties?: { schedule?: { properties?: object } } } | undefined;
    assert(schema?.properties?.schedule?.properties, "Pi did not receive the original automation tool's nested schema under its direct name");
    const baseline = Number(process.env.OMB_PI_STOCK_BYTES ?? "107327");
    assert(Number.isFinite(baseline) && baseline > 0, "Invalid OMB_PI_STOCK_BYTES");
    await runControlOmb(["send", "--bot", bot.id, "--text", "Hi again", "--url", origin]);
    const next = await runControlOmb(["wait", "--bot", bot.id, "--timeout", "30", "--url", origin]) as { status: string };
    assert.equal(next.status, "settled");
    assert(providerRequests[2]?.tools?.some(t => t.function?.name === "agents_workflow_guide") && !providerRequests[2]?.tools?.some(t => t.function?.name === "agents_trigger"), "A new user turn inherited a previously loaded tool");
    assert(initialBytes <= Math.floor(baseline * 0.2), `Budget exceeded: ${initialBytes} is more than 20% of ${baseline}`);
  }
  console.log(JSON.stringify({ status: wait.status, textBytes, toolBytes, initialBytes, toolCount: first.tools.length, appToolCount, providerRequests: providerRequests.length, ...(check ? { fullSchemaRetrieved: true } : {}) }));
} finally {
  await fixture?.close();
  await new Promise<void>(done => provider.close(() => done()));
}
