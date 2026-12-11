import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { launchVerificationServer, runControlOmb } from "./control-omb.ts";
import { fixtureApi } from "./testing/preview-fixture.ts";

const scratch = mkdtempSync(join(tmpdir(), "omb-lean-codex-"));
const dumpPath = join(scratch, "turn.json");
let fixture: Awaited<ReturnType<typeof launchVerificationServer>> | undefined;
try {
  const installed = process.env.OMB_LEAN_INSTALLED_ROOT ? resolve(process.env.OMB_LEAN_INSTALLED_ROOT) : undefined;
  fixture = await launchVerificationServer({ FAKE_CODEX_DUMP: dumpPath, FAKE_CODEX_DUMP_TURNS_ONLY: "1", FAKE_CODEX_MCP_START: "1", FAKE_CODEX_MEASURE_MCP: "1" },
    undefined, undefined, undefined, undefined, undefined, ["codex"], undefined, installed ? join(installed, "dist") : undefined,
    undefined, installed ? { entry: join(installed, "dist-server", "index.js"), cwd: installed } : undefined);
  const url = fixture.info.url;
  const api = fixtureApi(url);
  if (process.argv.includes("--check")) {
    for (const path of ["/api/local-computer", "/api/browser-sites", "/api/published-apps", "/api/bots/fixture/data/sheet"]) {
      const response = await fetch(url + path);
      if (response.status !== 410) throw new Error(`${path} was not retired (HTTP ${response.status})`);
    }
  }
  if (installed) {
    const response = await fetch(url + "/");
    if (!response.ok || !(await response.text()).includes('id="root"')) throw new Error("Installed UI did not load");
  }
  const { bot } = await api("POST", "/api/bots", {
    name: "Garden helper", modelSelection: { instanceId: "codex", model: "gpt-5.6-luna" },
  });
  await runControlOmb(["send", "--bot", bot.id, "--text", "Hi", "--url", url]);
  const wait = await runControlOmb(["wait", "--bot", bot.id, "--timeout", "25", "--url", url]) as { status: string };
  if (wait.status !== "settled") throw new Error(`Fixture turn did not settle: ${wait.status}`);
  const dump = JSON.parse(readFileSync(dumpPath, "utf8"));
  const calls: Array<{ method: string; params: Record<string, unknown> }> = dump.calls;
  const start = calls.find(({ method }) => method === "thread/start");
  const turn = calls.find(({ method }) => method === "turn/start");
  if (!start || !turn || typeof start.params.developerInstructions !== "string") {
    throw new Error(`Missing Codex calls or instructions: ${calls.map(({ method }) => method).join(", ")}`);
  }
  const content = turn.params.input;
  if (!Array.isArray(content)) throw new Error("Missing turn input");
  const text = content.filter((item) => item.type === "text").map((item) => item.text).join("\n");
  if (typeof text !== "string" || !text.includes("Hi")) throw new Error("Fixture message missing in Codex input");
  const normalize = (value: string) => value.replaceAll(fixture!.info.dataDir, "<fixture>").replaceAll(bot.id, "<bot>").replaceAll(bot.threadId, "<thread>");
  const bytes = (value: string) => Buffer.byteLength(normalize(value));
  if (process.env.OMB_LEAN_TRACE_FIXTURE === "1") {
    const preview = await api("GET", `/api/bots/${bot.id}/system-prompt`);
    console.error(JSON.stringify(preview.sections?.map(({ id, text }: { id: string; text: string }) => ({ id, bytes: bytes(text) }))));
    console.error(normalize(start.params.developerInstructions), "\n--- turn ---\n", normalize(text));
  }
  const toolLists = Object.entries(dump.mcpStartup ?? {}).map(([name, value]) => {
    const entry = value as { status: string; tools?: string[]; toolListBytes?: number; error?: string };
    return { name, status: entry.status, toolCount: entry.tools?.length, bytes: entry.toolListBytes, error: entry.error };
  });
  if (!toolLists.length || toolLists.some((entry) => entry.status !== "ready" || entry.bytes === undefined)) {
    throw new Error(`Fixture MCP measurements incomplete: ${JSON.stringify(toolLists)}`);
  }
  const developerInstructionsBytes = bytes(start.params.developerInstructions);
  const extraTurnTextBytes = bytes(text) - Buffer.byteLength("Hi");
  const measuredTextBytes = developerInstructionsBytes + extraTurnTextBytes;
  const mcpListBytes = toolLists.reduce((sum, item) => sum + (item.bytes ?? 0), 0);
  const appBytes = measuredTextBytes + mcpListBytes;
  console.log(JSON.stringify({ status: wait.status, developerInstructionsBytes, extraTurnTextBytes, measuredTextBytes,
    toolLists, mcpListBytes, appBytes, excludes: ["provider-owned instructions", "provider serialization"] }));
  if (process.argv.includes("--check") && appBytes > Math.floor(100_284 * 0.20)) {
    throw new Error(`Budget exceeded: ${appBytes} bytes; maximum 20% of the v0.1.201 stock fixture's 100284 bytes`);
  }
} finally {
  await fixture?.close();
  rmSync(scratch, { recursive: true, force: true });
}
