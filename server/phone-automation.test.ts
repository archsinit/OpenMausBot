import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

import { callPhoneTool, createPhoneClaim, runSteps, typePhoneText } from "./drivers/phone-proxy.ts";
import { harnessMcpRequest } from "./harness-mcp-request.ts";
import { phoneAutomationEnabled } from "./phone-automation.ts";
import { usbPhoneOffered, usbPhoneTakeoverEnabled } from "./phone-screen/flag.ts";
import { phoneRpc, type PhoneRpcDeps } from "./phones/rpc.ts";
import type { BundledSkill } from "./skill-library.ts";

describe("built-in phone automation retirement", () => {
  it("cannot be enabled by retained settings or engine/skill capabilities", () => {
    vi.stubEnv("OMB_PHONE_AUTOMATION", "1");
    vi.stubEnv("OMB_ADB_PATH", "/must-not-run-adb");
    vi.stubEnv("PH_ANDROID_SERIAL", "fake-connected-phone");
    try {
      expect(phoneAutomationEnabled()).toBe(false);
    } finally { vi.unstubAllEnvs(); }
    expect(usbPhoneTakeoverEnabled({ features: { usbPhoneTakeover: true } })).toBe(false);
    expect(usbPhoneOffered({ adapter: { capabilities: { phoneMcp: true } } }, [
      { manifest: { defaultEnabled: true, requiredCapabilities: ["phoneMcp"] } } as BundledSkill,
    ])).toBe(false);
  });

  it("refuses stale native and generic callback calls before any authorization, job or write", async () => {
    const touched = vi.fn(() => { throw new Error("must not execute"); });
    const deps: PhoneRpcDeps = { assertActive: touched, authorize: touched, phone: touched, run: touched, onWrite: touched };
    expect(await phoneRpc({ method: "tools/list" }, deps)).toEqual({ tools: [], instructions: "" });
    for (const name of ["PHONE_CALENDAR_LIST_EVENTS", "PHONE_SEND_MESSAGE", "execute", "PHONE_EXECUTE"]) {
      expect(await phoneRpc({ method: "tools/call", params: { name, arguments: { command: "anything" } } }, deps))
        .toMatchObject({ isError: true });
      expect(await callPhoneTool(name, {}, touched, touched)).toMatchObject({ isError: true });
    }
    expect(await runSteps("fake-connected-phone", [{ action: "tap", x: 1, y: 2 }], touched, touched))
      .toMatchObject({ isError: true });
    await expect(typePhoneText(touched, "never type", true, touched)).rejects.toThrow("unavailable");
    expect(await createPhoneClaim({ OMB_PHONE_TOKEN: "stale", OMB_HARNESS_URL: "http://127.0.0.1:1" }, touched)()).toMatchObject({ ok: false });
    expect(touched).not.toHaveBeenCalled();
  });

  it("a stale device proxy has no instructions, tools or transport even with a token", async () => {
    const transport = vi.fn(() => { throw new Error("must not fetch"); });
    vi.stubGlobal("fetch", transport);
    try {
      const connection = { kind: "device" as const, url: "http://127.0.0.1:1", token: "stale-token" };
      expect(await harnessMcpRequest({ jsonrpc: "2.0", id: 1, method: "initialize" }, connection))
        .toMatchObject({ result: { serverInfo: { name: "openmausbot-device" } } });
      expect(JSON.stringify(await harnessMcpRequest({ jsonrpc: "2.0", id: 2, method: "initialize" }, connection)))
        .not.toContain("instructions");
      expect(await harnessMcpRequest({ jsonrpc: "2.0", id: 3, method: "tools/list" }, connection))
        .toMatchObject({ result: { tools: [] } });
      const refused = await harnessMcpRequest({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "PHONE_GET_LOCATION" } }, connection);
      expect(refused).toMatchObject({ result: { isError: true } });
      expect(JSON.stringify(refused)).not.toMatch(/PHONE_|open.*app|try again/i);
      expect(transport).not.toHaveBeenCalled();
    } finally { vi.unstubAllGlobals(); }
  });

  it("a manually launched USB proxy lists nothing and refuses status/actions despite stale environment", async () => {
    const child = spawn(process.execPath, ["--experimental-strip-types", fileURLToPath(new URL("./drivers/phone-proxy.ts", import.meta.url))], {
      env: { PATH: process.env.PATH, OMB_ADB_PATH: "/must-not-run-adb", PH_ANDROID_SERIAL: "fake-connected-phone", OMB_PHONE_TOKEN: "stale", OMB_HARNESS_URL: "http://127.0.0.1:1" },
      stdio: ["pipe", "pipe", "pipe"],
    });
    let output = "";
    child.stdout.on("data", (chunk) => { output += chunk; });
    try {
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) + "\n");
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "status" } }) + "\n");
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "tap", arguments: { x: 1, y: 2 } } }) + "\n");
      await expect.poll(() => output.trim().split("\n").length).toBe(3);
      const rows = output.trim().split("\n").map((line) => JSON.parse(line));
      expect(rows.find((row) => row.id === 1).result).toEqual({ tools: [] });
      expect(rows.find((row) => row.id === 2).result.isError).toBe(true);
      expect(rows.find((row) => row.id === 3).result.isError).toBe(true);
    } finally {
      child.kill();
      await new Promise<void>((resolve) => child.once("close", () => resolve()));
    }
  });
});
