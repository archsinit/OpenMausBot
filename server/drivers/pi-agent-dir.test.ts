import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { removeTempDir } from "../testing/cleanup.ts";
import { ensurePiInjectModel } from "./pi.ts";
import { ownPiAgentDir, piAgentDir, readPiDefaultModel, withOwnPiAgentDir } from "./pi-agent-dir.ts";
import { encodeInjectId } from "./local-inject.ts";
import { piSystemPromptArgs } from "./pi-system-prompt.ts";
import { EngineHomes, engineHomes } from "../engine-homes/engine-homes.ts";

/** The same file or folder: a link on most systems, a hard link where Windows refuses a file link. */
const same = (a: string, b: string) => {
  const [x, y] = [statSync(a, { bigint: true }), statSync(b, { bigint: true })];
  return x.ino === y.ino && x.dev === y.dev;
};

describe("MausBot's own Pi agent folder", () => {
  let root: string, home: string, dataDir: string, person: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "omb-pi-agent-dir-"));
    home = join(root, "home");
    dataDir = join(home, ".openmausbot");
    person = join(home, ".pi", "agent");
    mkdirSync(join(person, "extensions"), { recursive: true });
    mkdirSync(join(person, "bin"), { recursive: true });
    writeFileSync(join(person, "bin", "rg"), "");
    writeFileSync(join(person, "auth.json"), '{"anthropic":{"type":"oauth"}}');
    writeFileSync(join(person, "models.json"), '{"providers":{"mine":{"models":[]}}}');
    writeFileSync(join(person, "settings.json"), JSON.stringify({
      defaultProvider: "anthropic", defaultModel: "claude-x", transport: "sse",
    }));
  });
  afterEach(async () => { await removeTempDir(root); });

  const env = () => ({ HOME: home });

  it("isolates plain provider profiles while carrying login, providers and model settings over", () => {
    const own = ownPiAgentDir(env(), "pi-1", dataDir, false)!;
    expect(own.startsWith(join(dataDir, "providers", "pi-own"))).toBe(true);
    expect(readdirSync(own).filter((name) => !name.startsWith(".")).sort()).toEqual(["auth.json", "bin", "models.json", "settings.json"]);
    expect(same(join(own, "auth.json"), join(person, "auth.json"))).toBe(true);
    expect(same(join(own, "bin"), join(person, "bin"))).toBe(true);
    expect(lstatSync(join(own, "models.json")).isSymbolicLink()).toBe(false);
    expect(JSON.parse(readFileSync(join(own, "settings.json"), "utf8"))).toEqual({ defaultProvider: "anthropic", defaultModel: "claude-x", transport: "sse" });
    expect(readPiDefaultModel({ ...env(), PI_CODING_AGENT_DIR: own })).toBe("anthropic/claude-x");
    // Each instance gets its own.
    expect(ownPiAgentDir(env(), "pi-2", dataDir, false)).not.toBe(own);
  });

  it("points the environment at it, and leaves it alone on a Team Cloud or when the person's folder is MausBot's already", () => {
    const pointed = withOwnPiAgentDir(env(), "pi-1", dataDir, false);
    expect(piAgentDir(pointed)).toBe(pointed.PI_CODING_AGENT_DIR);
    expect(pointed.PI_CODING_AGENT_DIR!.startsWith(dataDir)).toBe(true);
    expect(withOwnPiAgentDir(env(), "pi-1", dataDir, true)).toEqual(env());
    const inData = { ...env(), PI_CODING_AGENT_DIR: join(dataDir, "elsewhere") };
    expect(withOwnPiAgentDir(inData, "pi-1", dataDir, false)).toEqual(inData);
  });

  it("copies from a Pi agent folder the person named themselves", () => {
    const named = join(root, "pi-work");
    mkdirSync(named, { recursive: true });
    writeFileSync(join(named, "auth.json"), "{}");
    const own = ownPiAgentDir({ ...env(), PI_CODING_AGENT_DIR: named }, "pi-1", dataDir, false)!;
    expect(same(join(own, "auth.json"), join(named, "auth.json"))).toBe(true);
    expect(existsSync(join(own, "AGENTS.md"))).toBe(false);
  });

  it.each(["SYSTEM.md", "APPEND_SYSTEM.md", "AGENTS.md", "AGENTS.override.md", "AGENTS.MD", "CLAUDE.md", "CLAUDE.MD", "mcp.json", "trust.json", "keybindings.json", "future-policy.json"])("retains the original root for operator %s", (name) => {
    writeFileSync(join(person, name), "{}");
    const original = env();
    expect(withOwnPiAgentDir(original, "pi-1", dataDir, false)).toBe(original);
    expect(existsSync(join(dataDir, "providers"))).toBe(false);
  });

  it.each(["extensions", "skills", "prompts", "themes", "packages"])("isolates empty %s but retains nonempty resources", (name) => {
    mkdirSync(join(person, name), { recursive: true });
    expect(ownPiAgentDir(env(), "pi-1", dataDir, false)).not.toBeNull();
    writeFileSync(join(person, name, "custom.txt"), "Operator resource");
    expect(withOwnPiAgentDir(env(), "pi-1", dataDir, false)).toEqual(env());
  });

  it.each([
    { packages: ["npm:mine"] }, { extensions: ["./edit.ts"] }, { skills: ["./my-skills"] },
    { prompts: ["./my-prompts"] }, { themes: ["./my-theme.json"] }, { theme: "dark" },
    { extensions: [] }, { packages: [] }, { quietStartup: false }, { futurePreference: {} },
    { retry: { futurePolicy: "./policy" } }, { retry: { provider: { extra: true } } }, { defaultModel: {} },
  ])("retains all non-provider settings without rewriting %j", (custom) => {
    const text = JSON.stringify({ defaultProvider: "anthropic", ...custom }, null, 4);
    writeFileSync(join(person, "settings.json"), text);
    expect(ownPiAgentDir(env(), "pi-1", dataDir, false)).toBeNull();
    expect(readFileSync(join(person, "settings.json"), "utf8")).toBe(text);
    expect(existsSync(join(dataDir, "providers"))).toBe(false);
  });

  it("copies plain connection settings byte-for-byte without dropping nested provider preferences", () => {
    const text = JSON.stringify({ defaultModel: "model", retry: { enabled: true, provider: { maxRetries: 2 } },
      httpIdleTimeoutMs: "disabled", websocketConnectTimeoutMs: 1234, shellPath: "/bin/sh" }, null, 4);
    writeFileSync(join(person, "settings.json"), text);
    const own = ownPiAgentDir(env(), "pi-1", dataDir, false)!;
    expect(own).not.toBeNull();
    expect(readFileSync(join(own, "settings.json"), "utf8")).toBe(text);
  });

  it.skipIf(process.platform === "win32")("retains dangling operator configuration and resource links", () => {
    rmSync(join(person, "settings.json"));
    symlinkSync(join(root, "missing-settings.json"), join(person, "settings.json"));
    expect(ownPiAgentDir(env(), "pi-1", dataDir, false)).toBeNull();
    rmSync(join(person, "settings.json"));
    rmSync(join(person, "extensions"), { recursive: true });
    symlinkSync(join(root, "missing-resources"), join(person, "extensions"));
    expect(ownPiAgentDir(env(), "pi-1", dataDir, false)).toBeNull();
  });

  it.each(["not json", "null", "[]", "42"])("retains malformed or unknown settings %s", (text) => {
    writeFileSync(join(person, "settings.json"), text);
    expect(ownPiAgentDir(env(), "pi-1", dataDir, false)).toBeNull();
  });

  it.skipIf(process.platform === "win32")("retains unreadable operator settings and resource directories", () => {
    const path = join(person, "settings.json");
    chmodSync(path, 0);
    try { expect(ownPiAgentDir(env(), "pi-1", dataDir, false)).toBeNull(); }
    finally { chmodSync(path, 0o600); }
    const dir = join(person, "extensions");
    chmodSync(dir, 0);
    try { expect(ownPiAgentDir(env(), "pi-1", dataDir, false)).toBeNull(); }
    finally { chmodSync(dir, 0o700); }
  });

  it("preserves explicit root, relative resource paths, subsequent edits and SYSTEM precedence", () => {
    const named = join(root, "pi-work");
    mkdirSync(named);
    const settings = JSON.stringify({ extensions: ["./edit.ts"] });
    writeFileSync(join(named, "settings.json"), settings);
    writeFileSync(join(named, "edit.ts"), "First operator extension");
    writeFileSync(join(named, "SYSTEM.md"), "Operator SYSTEM");
    const original = { ...env(), PI_CODING_AGENT_DIR: named };
    const pointed = withOwnPiAgentDir(original, "pi-1", dataDir, false);
    expect(pointed).toBe(original);
    expect(piSystemPromptArgs(root, pointed)).toEqual([]);
    const resource = JSON.parse(readFileSync(join(piAgentDir(pointed), "settings.json"), "utf8")).extensions[0];
    expect(readFileSync(join(piAgentDir(pointed), resource), "utf8")).toBe("First operator extension");
    writeFileSync(join(named, "edit.ts"), "Edited operator extension");
    expect(readFileSync(join(piAgentDir(withOwnPiAgentDir(original, "pi-1", dataDir, false)), resource), "utf8")).toBe("Edited operator extension");
    expect(readFileSync(join(named, "settings.json"), "utf8")).toBe(settings);
    expect(existsSync(join(dataDir, "providers"))).toBe(false);
  });

  it("bypasses personal-root inspection on Team Clouds and for already-scoped homes", () => {
    const homes = new EngineHomes();
    homes.start({ dataDir, serverHome: home, audienceOf: () => "team", threads: () => [] });
    const active = vi.spyOn(engineHomes, "active").mockImplementation(() => homes.active());
    const poisoned = { get HOME(): string { throw new Error("foreign home inspected"); } };
    try {
      expect(withOwnPiAgentDir(poisoned, "pi-1", dataDir)).toBe(poisoned);
      const scoped = { HOME: home, PI_CODING_AGENT_DIR: join(dataDir, "audience", "agent") };
      expect(withOwnPiAgentDir(scoped, "pi-1", dataDir, false)).toBe(scoped);
    } finally { active.mockRestore(); homes.stop(); }
  });

  it("keeps MausBot's local models out of the person's models.json, and picks up the person's later changes", () => {
    const pointed = withOwnPiAgentDir(env(), "pi-1", dataDir, false);
    const own = pointed.PI_CODING_AGENT_DIR!;
    ensurePiInjectModel(encodeInjectId("omlx", "MiniMax-M3-4bit"), pointed);
    expect(readFileSync(join(person, "models.json"), "utf8")).toBe('{"providers":{"mine":{"models":[]}}}');
    expect(JSON.parse(readFileSync(join(own, "models.json"), "utf8")).providers.omlx).toBeDefined();
    // Unchanged on the person's side: the turn's own rows stay.
    ownPiAgentDir(env(), "pi-1", dataDir, false);
    expect(JSON.parse(readFileSync(join(own, "models.json"), "utf8")).providers.omlx).toBeDefined();
    writeFileSync(join(person, "models.json"), '{"providers":{"mine":{"models":[]},"theirs":{"models":[]}}}');
    ownPiAgentDir(env(), "pi-1", dataDir, false);
    expect(JSON.parse(readFileSync(join(own, "models.json"), "utf8")).providers.theirs).toBeDefined();
  });

  it("works with nothing to carry over, and links a login the person makes later", () => {
    rmSync(join(home, ".pi"), { recursive: true, force: true });
    const own = ownPiAgentDir(env(), "pi-1", dataDir, false)!;
    expect(readdirSync(own)).toEqual([]);
    // What Pi wrote for itself while the person had no login gives way to theirs.
    writeFileSync(join(own, "auth.json"), "{}");
    mkdirSync(person, { recursive: true });
    writeFileSync(join(person, "auth.json"), '{"openai":{"type":"api_key"}}');
    ownPiAgentDir(env(), "pi-1", dataDir, false);
    expect(same(join(own, "auth.json"), join(person, "auth.json"))).toBe(true);
  });

  it.skipIf(process.platform === "win32")("drops a link to a login the person removed, so Pi never writes through it", () => {
    const own = ownPiAgentDir(env(), "pi-1", dataDir, false)!;
    rmSync(join(person, "auth.json"));
    ownPiAgentDir(env(), "pi-1", dataDir, false);
    expect(() => lstatSync(join(own, "auth.json"))).toThrow();
    // A link MausBot did not make that points elsewhere is replaced too.
    writeFileSync(join(person, "auth.json"), "{}");
    symlinkSync(join(root, "elsewhere.json"), join(own, "auth.json"));
    ownPiAgentDir(env(), "pi-1", dataDir, false);
    expect(same(join(own, "auth.json"), join(person, "auth.json"))).toBe(true);
  });
});
