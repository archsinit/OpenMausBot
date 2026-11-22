import { spawn, type ChildProcess } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { PHONE_STEP_TOOLS } from "../../shared/phone-steps.ts";
import { PHONE_AUTOMATION_DISABLED } from "../phone-automation.ts";
import { waitForExit } from "../testing/cleanup.ts";
import { TOOLS, callPhoneTool, createPhoneClaim, findPackages, launchTarget, parseDevices, parseLaunchablePackages, parseSteps, parseUiNodes, runSteps, typePhoneText, type PhoneStep } from "./phone-proxy.ts";

describe("phone MCP parsing", () => {
  it("keeps physical USB devices distinguishable from network and emulator transports", () => {
    expect(parseDevices(`List of devices attached
USB123 device product:husky model:Pixel_8 usb:1-2 transport_id:4
emulator-5554 device product:sdk model:Emulator transport_id:6
192.0.2.4:5555 device product:remote model:Remote transport_id:7
`)).toEqual([
      { serial: "USB123", state: "device", connection: "usb", model: "Pixel 8" },
      { serial: "emulator-5554", state: "device", connection: "emulator", model: "Emulator" },
      { serial: "192.0.2.4:5555", state: "device", connection: "network", model: "Remote" },
    ]);
  });

  it("extracts unique launchable packages", () => {
    expect(parseLaunchablePackages(`2 activities found:
      com.ubercab/.presidio.RootActivity
      net.skyscanner.android.main/net.skyscanner.shell.SplashActivity
      com.ubercab/.presidio.RootActivity
    `)).toEqual(["com.ubercab", "net.skyscanner.android.main"]);
  });

  it("resolves common human app names before using package-name heuristics", () => {
    const packages = ["com.ubercab", "net.skyscanner.android.main", "com.example.other"];
    expect(findPackages("Uber", packages)).toEqual(["com.ubercab"]);
    expect(findPackages("Skyscanner", packages)).toEqual(["net.skyscanner.android.main"]);
  });

  it("tells the bot to pass a package name when no app name matches", () => {
    const packages = ["com.taobao.idlefish", "com.ubercab"];
    expect(() => launchTarget("闲鱼", packages)).toThrow("call list_apps without a query and pass the package name");
    expect(launchTarget("com.taobao.idlefish", packages)).toBe("com.taobao.idlefish");
  });

  it("keeps naming the candidates when an app name is ambiguous", () => {
    expect(() => launchTarget("taobao", ["com.taobao.idlefish", "com.taobao.taobao"])).toThrow("App name is ambiguous: com.taobao.idlefish, com.taobao.taobao");
  });

  it("offers keys that turn the screen on and off", () => {
    const press = TOOLS.find((tool) => tool.name === "press") as { inputSchema: { properties: { key: { enum: string[] } } } } | undefined;
    expect(press?.inputSchema.properties.key.enum).toEqual(expect.arrayContaining(["wakeup", "sleep"]));
  });

  it("turns Android UI XML into tap-ready visible nodes", () => {
    expect(parseUiNodes(`<?xml version="1.0"?><hierarchy><node text="Where to?" resource-id="com.ubercab:id/input" class="android.widget.TextView" content-desc="Destination" bounds="[12,100][400,180]" /></hierarchy>`)).toEqual([
      { text: "Where to?", description: "Destination", id: "com.ubercab:id/input", className: "android.widget.TextView", bounds: [12, 100, 400, 180] },
    ]);
  });
});

describe("retired phone text input", () => {
  it.each(["ASCII text", "二手 iPad +86 😀", "", "x".repeat(257)])("never reads, clears, types or changes the keyboard (%s)", async (text) => {
    const shell = vi.fn(async () => "com.android.adbkeyboard/.AdbIME");
    for (const clear of [false, true]) {
      await expect(typePhoneText(shell, text, clear, shell)).rejects.toThrow(PHONE_AUTOMATION_DISABLED);
    }
    expect(shell).not.toHaveBeenCalled();
  });
});

describe("retired phone automation", () => {
  it.each([{}, { OMB_HARNESS_URL: "http://127.0.0.1:8799", OMB_PHONE_TOKEN: "legacy-token", OMB_PHONE_SCREEN_ENABLED: "1" }])("refuses claims without contacting the harness (%j)", async (env) => {
    const fetchImpl = vi.fn<typeof fetch>();
    const claim = createPhoneClaim(env, fetchImpl);
    await expect(claim()).resolves.toEqual({ ok: false, message: PHONE_AUTOMATION_DISABLED });
    await expect(claim(true)).resolves.toEqual({ ok: false, message: PHONE_AUTOMATION_DISABLED });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it.each([...TOOLS.map(tool => tool.name), "unknown"])("refuses %s before claiming or executing adb", async (name) => {
    const claim = vi.fn(async () => ({ ok: true as const }));
    const adb = vi.fn(async () => Buffer.from(""));
    await expect(callPhoneTool(name, { serial: "FAKE123", text: "private", steps: [{ action: "tap", x: 1, y: 2 }] }, claim, adb))
      .resolves.toEqual({ content: [{ type: "text", text: PHONE_AUTOMATION_DISABLED }], isError: true });
    expect(claim).not.toHaveBeenCalled();
    expect(adb).not.toHaveBeenCalled();
  });
});

describe("phone batch step parsing", () => {
  it.each([
    { case: "coerces named fields", raw: [{ action: "Tap", x: "540", y: 1200 }], steps: [{ action: "tap", x: 540, y: 1200 }] },
    { case: "keeps a numeric code a string", raw: [{ action: "type_text", text: "10001" }, { action: "type_text", text: 10001 }], steps: [{ action: "type_text", text: "10001" }, { action: "type_text", text: "10001" }] },
    { case: "coerces a match index and exact", raw: [{ action: "tap_text", text: "Search", index: "1", exact: "true" }, { action: "tap_text", text: "Search", exact: "false" }], steps: [{ action: "tap_text", text: "Search", index: 1, exact: true }, { action: "tap_text", text: "Search", exact: false }] },
    { case: "treats null and empty fields as absent", raw: [{ action: "tap_text", text: "Search", index: null, exact: "", seconds: null }, { action: "wait", seconds: "" }], steps: [{ action: "tap_text", text: "Search" }, { action: "wait" }] },
    { case: "lowercases action, key and direction", raw: [{ action: "PRESS", key: "Enter" }, { action: "swipe", direction: "UP" }], steps: [{ action: "press", key: "enter" }, { action: "swipe", direction: "up" }] },
    { case: "ignores fields no action takes", raw: [{ action: "read_screen", verify: true }, { action: "open_app", name: "Settings", why: "check" }], steps: [{ action: "read_screen" }, { action: "open_app", name: "Settings" }] },
    { case: "parses steps given as JSON text", raw: '[{"action":"read_screen"}]', steps: [{ action: "read_screen" }] },
    { case: "parses a step given as JSON text", raw: ['{"action":"press","key":"back"}'], steps: [{ action: "press", key: "back" }] },
    { case: "accepts waits from 0 and above 60", raw: [{ action: "wait" }, { action: "wait", seconds: 0 }, { action: "wait", seconds: "75" }], steps: [{ action: "wait" }, { action: "wait", seconds: 0 }, { action: "wait", seconds: 75 }] },
    { case: "accepts 10 steps", raw: Array(10).fill({ action: "read_screen" }), steps: Array(10).fill({ action: "read_screen" }) },
    { case: "coerces both coordinates", raw: [{ action: "tap", x: "540", y: "1200" }], steps: [{ action: "tap", x: 540, y: 1200 }] },
    { case: "counts text to type in characters, as type_text does", raw: [{ action: "type_text", text: "😀".repeat(256) }], steps: [{ action: "type_text", text: "😀".repeat(256) }] },
    { case: "treats a null or empty serial on a step as absent", raw: [{ action: "read_screen", serial: null }, { action: "read_screen", serial: "" }], steps: [{ action: "read_screen" }, { action: "read_screen" }] },
    { case: "coerces clear on text to type", raw: [{ action: "type_text", text: "x", clear: true }, { action: "type_text", text: "x", clear: "true" }], steps: [{ action: "type_text", text: "x", clear: true }, { action: "type_text", text: "x", clear: true }] },
    { case: "ignores fields named like an object's built-ins", raw: '[{"action":"read_screen","constructor":"x","toString":"y","__proto__":{"action":"tap"}}]', steps: [{ action: "read_screen" }] },
  ])("$case", ({ raw, steps }) => {
    expect(parseSteps(raw)).toEqual(steps);
  });

  it.each([
    { case: "a wait field on another action", raw: [{ action: "tap", x: 1, y: 2, seconds: 5 }], error: 'Step 1 (tap) does not take seconds; put a separate {"action":"wait","seconds":5} step after it. No step was performed.' },
    { case: "a field of another action", raw: [{ action: "tap", x: 1, y: 2, text: "Go" }], error: 'Step 1 (tap) does not take text, which belongs to tap_text or type_text; write it like {"action":"tap","x":540,"y":1200}. No step was performed.' },
    { case: "missing fields", raw: [{ action: "tap" }], error: 'Step 1 (tap) needs x and y, e.g. {"action":"tap","x":540,"y":1200}. No step was performed.' },
    { case: "a missing field in a later step", raw: [{ action: "read_screen" }, { action: "type_text", text: "" }], error: 'Step 2 (type_text) needs text, e.g. {"action":"type_text","text":"iPad mini"}. No step was performed.' },
    { case: "a screenshot step", raw: [{ action: "screenshot" }], error: "Step 1: screenshot returns an image and cannot be a batch step; use read_screen, or call screenshot after the batch. No step was performed." },
    { case: "a batch step", raw: [{ action: "batch", steps: [{ action: "read_screen" }] }], error: "Step 1: a batch cannot be a batch step; put its steps in this list. No step was performed." },
    { case: "an action that is not a step", raw: [{ action: "status" }], error: 'Step 1 needs an action from open_app, tap_text, tap, swipe, type_text, press, read_screen, wait, e.g. {"action":"tap_text","text":"Search"}. No step was performed.' },
    { case: "a wait that is not a number", raw: [{ action: "wait", seconds: "x" }], error: 'Step 1 (wait) needs seconds as a number from 0 to 60, e.g. {"action":"wait","seconds":3}. No step was performed.' },
    { case: "coordinates off the screen", raw: [{ action: "tap", x: -1, y: 2 }], error: 'Step 1 (tap) needs x and y from 0 to 10000, e.g. {"action":"tap","x":540,"y":1200}. No step was performed.' },
    { case: "a fractional match index", raw: [{ action: "tap_text", text: "Search", index: "1.5" }], error: 'Step 1 (tap_text) needs index as a whole number from 0, e.g. {"action":"tap_text","text":"Search","index":1}. No step was performed.' },
    { case: "an exact that is not true or false", raw: [{ action: "tap_text", text: "Search", exact: "yes" }], error: 'Step 1 (tap_text) needs exact as true or false, e.g. {"action":"tap_text","text":"Search","exact":true}. No step was performed.' },
    { case: "blank text to tap", raw: [{ action: "tap_text", text: "  " }], error: 'Step 1 (tap_text) needs text that is not blank, e.g. {"action":"tap_text","text":"Search"}. No step was performed.' },
    { case: "a blank app name", raw: [{ action: "open_app", name: " " }], error: `Step 1 (open_app) needs name, an app's English name or package name, e.g. {"action":"open_app","name":"Settings"}. No step was performed.` },
    { case: "text too long to type", raw: [{ action: "type_text", text: "a".repeat(257) }], error: 'Step 1 (type_text) needs text of at most 256 characters, e.g. {"action":"type_text","text":"iPad mini"}. No step was performed.' },
    { case: "an unknown swipe direction", raw: [{ action: "swipe", direction: "north" }], error: 'Step 1 (swipe) needs direction as one of up, down, left, right, e.g. {"action":"swipe","direction":"up"}. No step was performed.' },
    { case: "an unknown key", raw: [{ action: "press", key: "f13" }], error: 'Step 1 (press) needs key as one of back, delete, down, enter, escape, home, left, recent, return, right, sleep, space, tab, up, wakeup, e.g. {"action":"press","key":"enter"}. No step was performed.' },
    { case: "a step that is not an object", raw: ["read_screen"], error: 'Step 1 needs to be an object such as {"action":"tap_text","text":"Search"}. No step was performed.' },
    { case: "11 steps", raw: Array(11).fill({ action: "read_screen" }), error: "A batch runs at most 10 steps, not 11; split them into several batches. No step was performed." },
    { case: "no steps", raw: undefined, error: 'steps needs a list of 1 to 10 steps, e.g. {"steps":[{"action":"tap_text","text":"Search"},{"action":"read_screen"}]}. No step was performed.' },
    { case: "an empty step list", raw: [], error: 'steps needs a list of 1 to 10 steps, e.g. {"steps":[{"action":"tap_text","text":"Search"},{"action":"read_screen"}]}. No step was performed.' },
    { case: "an empty list as text, after a valid step", raw: [{ action: "tap", x: 540, y: 1200 }, { action: "type_text", text: [] }], error: 'Step 2 (type_text) needs text as a single value, not a list or an object, e.g. {"action":"type_text","text":"iPad mini"}. No step was performed.' },
    { case: "a negative match index", raw: [{ action: "tap_text", text: "Search", index: -1 }], error: 'Step 1 (tap_text) needs index as a whole number from 0, e.g. {"action":"tap_text","text":"Search","index":1}. No step was performed.' },
    { case: "a y off the screen", raw: [{ action: "tap", x: 1, y: -1 }], error: 'Step 1 (tap) needs x and y from 0 to 10000, e.g. {"action":"tap","x":540,"y":1200}. No step was performed.' },
    { case: "an x past 10000", raw: [{ action: "tap", x: 10001, y: 2 }], error: 'Step 1 (tap) needs x and y from 0 to 10000, e.g. {"action":"tap","x":540,"y":1200}. No step was performed.' },
    { case: "a coordinate that is not a number", raw: [{ action: "tap", x: true, y: 1200 }], error: 'Step 1 (tap) needs x and y from 0 to 10000, e.g. {"action":"tap","x":540,"y":1200}. No step was performed.' },
    { case: "a blank coordinate string", raw: [{ action: "tap", x: " ", y: 1200 }], error: 'Step 1 (tap) needs x and y from 0 to 10000, e.g. {"action":"tap","x":540,"y":1200}. No step was performed.' },
    { case: "a negative wait", raw: [{ action: "wait", seconds: -1 }], error: 'Step 1 (wait) needs seconds as a number from 0 to 60, e.g. {"action":"wait","seconds":3}. No step was performed.' },
    { case: "a negative wait on another action", raw: [{ action: "tap", x: 1, y: 2, seconds: -1 }], error: 'Step 1 (tap) does not take seconds; put a separate {"action":"wait","seconds":3} step after it. No step was performed.' },
    { case: "a clear that is not true or false", raw: [{ action: "type_text", text: "x", clear: "yes" }], error: 'Step 1 (type_text) needs clear as true or false, e.g. {"action":"type_text","text":"iPad mini","clear":true}. No step was performed.' },
    { case: "true or false as text", raw: [{ action: "type_text", text: false }], error: 'Step 1 (type_text) needs text as a string, not true or false, e.g. {"action":"type_text","text":"iPad mini"}. No step was performed.' },
    { case: "a wait given as true", raw: [{ action: "wait", seconds: true }], error: 'Step 1 (wait) needs seconds as a number from 0 to 60, e.g. {"action":"wait","seconds":3}. No step was performed.' },
    { case: "a serial on a step", raw: [{ action: "tap", x: 1, y: 2, serial: "B" }], error: 'Step 1 names a serial, but a batch runs on one phone; set serial once beside steps, e.g. {"serial":"B","steps":[{"action":"read_screen"}]}. No step was performed.' },
    { case: "a serial on a step that is not text", raw: [{ action: "read_screen", serial: ["B"] }], error: 'Step 1 names a serial, but a batch runs on one phone; set serial once beside steps, e.g. {"serial":"<serial>","steps":[{"action":"read_screen"}]}. No step was performed.' },
    { case: "an action given as a list", raw: [{ action: ["read_screen"] }], error: 'Step 1 needs an action from open_app, tap_text, tap, swipe, type_text, press, read_screen, wait, e.g. {"action":"tap_text","text":"Search"}. No step was performed.' },
    { case: "a missing field before a list", raw: [{ action: "tap", x: [1] }], error: 'Step 1 (tap) needs y, e.g. {"action":"tap","x":540,"y":1200}. No step was performed.' },
    { case: "a zero wait on another action", raw: [{ action: "tap", x: 1, y: 2, seconds: 0 }], error: 'Step 1 (tap) does not take seconds; put a separate {"action":"wait","seconds":0} step after it. No step was performed.' },
    { case: "an endless wait on another action", raw: [{ action: "tap", x: 1, y: 2, seconds: "Infinity" }], error: 'Step 1 (tap) does not take seconds; put a separate {"action":"wait","seconds":3} step after it. No step was performed.' },
    { case: "a list as a wait on another action", raw: [{ action: "tap", x: 1, y: 2, seconds: [5] }], error: 'Step 1 (tap) does not take seconds; put a separate {"action":"wait","seconds":3} step after it. No step was performed.' },
    { case: "a swipe shorter than 50 pixels", raw: [{ action: "swipe", direction: "up", distance: 10 }], error: 'Step 1 (swipe) needs x and y from 0 to 10000, distance from 50 to 10000 and duration_ms from 50 to 2000, e.g. {"action":"swipe","direction":"up","x":300,"y":1400,"distance":400,"duration_ms":800}. No step was performed.' },
    { case: "a swipe step lasting 2001 ms", raw: [{ action: "swipe", direction: "up", duration_ms: 2001 }], error: 'Step 1 (swipe) needs x and y from 0 to 10000, distance from 50 to 10000 and duration_ms from 50 to 2000, e.g. {"action":"swipe","direction":"up","x":300,"y":1400,"distance":400,"duration_ms":800}. No step was performed.' },
    { case: "a tap held for 0 ms", raw: [{ action: "tap", x: 540, y: 900, duration_ms: 0 }], error: 'Step 1 (tap) needs duration_ms from 50 to 2000, e.g. {"action":"tap","x":540,"y":900,"duration_ms":1000}. No step was performed.' },
    { case: "a tap held for 49 ms", raw: [{ action: "tap", x: 540, y: 900, duration_ms: 49 }], error: 'Step 1 (tap) needs duration_ms from 50 to 2000, e.g. {"action":"tap","x":540,"y":900,"duration_ms":1000}. No step was performed.' },
    { case: "a tap held for 2001 ms", raw: [{ action: "tap", x: 540, y: 900, duration_ms: 2001 }], error: 'Step 1 (tap) needs duration_ms from 50 to 2000, e.g. {"action":"tap","x":540,"y":900,"duration_ms":1000}. No step was performed.' },
    { case: "a distance on an action that is not swipe", raw: [{ action: "press", key: "enter", distance: 400 }], error: 'Step 1 (press) does not take distance, which belongs to swipe; write it like {"action":"press","key":"enter"}. No step was performed.' },
    { case: "a duration on an action that is neither tap nor swipe", raw: [{ action: "press", key: "enter", duration_ms: 1000 }], error: 'Step 1 (press) does not take duration_ms, which belongs to tap or swipe; write it like {"action":"press","key":"enter"}. No step was performed.' },
  ])("refuses $case", ({ raw, error }) => {
    expect(() => parseSteps(raw)).toThrow(new Error(error));
  });

  const VALID_FIELDS: Record<string, Record<string, unknown>> = {
    open_app: { name: "Settings" },
    tap_text: { text: "Search", exact: true, index: 1 },
    tap: { x: 540, y: 1200 },
    swipe: { direction: "up" },
    type_text: { text: "iPad mini" },
    press: { key: "enter" },
    wait: { seconds: 3 },
  };
  it.each(Object.entries(VALID_FIELDS).flatMap(([action, fields]) => Object.keys(fields).flatMap((field) => [
    { action, field, kind: "a list", step: { action, ...fields, [field]: ["hello", "world"] } },
    { action, field, kind: "an object", step: { action, ...fields, [field]: { value: 1 } } },
  ])))("refuses $kind as $action's $field", ({ action, field, step }) => {
    expect(() => parseSteps([step])).toThrow(new RegExp(`^Step 1 \\(${action}\\) needs ${field} as a single value, not a list or an object, e\\.g\\. \\{"action":"${action}".*\\}\\. No step was performed\\.$`));
  });
});

describe("retired phone batch runs", () => {
  it.each(([[], [{ action: "tap", x: 540, y: 1200 }, { action: "read_screen" }], [{ action: "wait", seconds: 60 }]] as PhoneStep[][]).map(steps => ({ steps })))("refuses a batch without claiming, waiting or performing steps ($steps)", async ({ steps }) => {
    const claim = vi.fn(async () => ({ ok: true as const }));
    const perform = vi.fn(async () => "unexpected");
    await expect(runSteps("FAKE123", steps, claim, perform)).resolves.toEqual({
      content: [{ type: "text", text: PHONE_AUTOMATION_DISABLED }], isError: true,
    });
    expect(claim).not.toHaveBeenCalled();
    expect(perform).not.toHaveBeenCalled();
  });
});

describe("phone MCP tool surface", () => {
  type Property = { enum?: string[]; description?: string };
  const tool = (name: string) => TOOLS.find((candidate) => candidate.name === name) as unknown as {
    description: string;
    inputSchema: { properties: Record<string, Property> & { steps: { maxItems: number; items: { properties: Record<string, Property> } } } };
  };

  it("keeps every schema flat", () => {
    expect(JSON.stringify({ tools: TOOLS })).not.toMatch(/"(oneOf|anyOf|allOf|const|format)":/);
  });

  it("offers the shared step tools and wait as steps, each field naming its action", () => {
    const steps = tool("batch").inputSchema.properties.steps;
    expect(steps.items.properties.action.enum).toEqual([...PHONE_STEP_TOOLS, "wait"]);
    expect(steps.maxItems).toBe(10);
    expect(tool("batch").inputSchema.properties.serial).toEqual({ type: "string" });
    for (const name of PHONE_STEP_TOOLS) {
      for (const field of Object.keys(tool(name).inputSchema.properties).filter((key) => key !== "serial")) {
        expect(steps.items.properties[field]?.description?.split(": ")[0].split(" and "), `${name}.${field}`).toContain(name);
      }
    }
    expect(steps.items.properties.seconds.description).toBe("wait: how long to wait, 0 to 60, default 2.");
    expect(steps.items.properties.index.description).toBe("tap_text: which match of the text, from 0.");
  });

  it("describes batch as designed", () => {
    expect(tool("batch").description).toBe('Run up to 10 phone steps in order in one call. A step is one of open_app, tap_text, tap, swipe, type_text, press, read_screen or wait, with that tool\'s fields: {action, ...fields}. Add read_screen as the last step to see the result; the batch returns the screen only at a read_screen step. A wait step (0 to 60 s) gives content time to load. It stops at the first failing step. End a batch where the next screen is uncertain, such as after a step that may open a dialog, and read it before acting further. Example: {"steps":[{"action":"tap_text","text":"Search"},{"action":"type_text","text":"iPad mini"},{"action":"press","key":"enter"},{"action":"wait","seconds":3},{"action":"read_screen"}]}');
  });

  it("points read_screen and the actions at batch", () => {
    expect(tool("read_screen").description).toBe("Read visible text, accessibility labels, resource ids, and pixel bounds from the connected Android screen. Use it before choosing what to act on. To act and see the result in one call, put the action and read_screen in one batch.");
    for (const name of ["open_app", "tap_text", "tap", "swipe", "type_text", "press"]) {
      expect(tool(name).description).toMatch(/\. To do several steps, or to act and then read the screen, in one call, use batch\.$/);
      expect(tool(name).description).not.toContain("then use read_screen to verify");
    }
  });

  it("offers swipe a start, a distance and a duration, and tap a duration to hold, as designed", () => {
    expect(tool("swipe").description).toBe("Swipe the Android screen in a direction. By default the finger moves half the screen through the centre in 260 ms. To scroll a list, a pane or a picker wheel by a chosen amount, give x and y (where the finger starts), distance (pixels it moves) and duration_ms (longer is slower). To do several steps, or to act and then read the screen, in one call, use batch.");
    expect(tool("swipe").inputSchema).toEqual({ type: "object", properties: { direction: { type: "string", enum: ["up", "down", "left", "right"] }, x: { type: "number" }, y: { type: "number" }, distance: { type: "number" }, duration_ms: { type: "integer" }, serial: { type: "string" } }, required: ["direction"] });
    expect(tool("tap").description).toBe("Tap Android screen pixel coordinates obtained from read_screen or screenshot. Add duration_ms to hold the tap; about 1000 is a long press. To do several steps, or to act and then read the screen, in one call, use batch.");
    expect(tool("tap").inputSchema).toEqual({ type: "object", properties: { x: { type: "number" }, y: { type: "number" }, duration_ms: { type: "integer" }, serial: { type: "string" } }, required: ["x", "y"] });
  });

  it("tells a step what distance and duration_ms mean, naming their actions", () => {
    const fields = tool("batch").inputSchema.properties.steps.items.properties;
    expect(fields.distance).toEqual({ type: "number", description: "swipe: pixels the finger moves, 50 to 10000, default half the screen." });
    expect(fields.duration_ms).toEqual({ type: "integer", description: "tap and swipe: milliseconds a tap is held or a swipe takes, 50 to 2000; without it a tap is not held and a swipe takes 260." });
  });

  it("tells the bot that other text needs ADBKeyBoard switched on, not chosen as the keyboard", () => {
    expect(tool("type_text").description).toContain("other text, such as Chinese, emoji or +, needs the ADBKeyBoard app switched on in the phone's keyboard list.");
  });

  it("keeps serial out of a step's fields", () => {
    expect(tool("batch").inputSchema.properties.steps.items.properties).not.toHaveProperty("serial");
  });

  it("keeps the batch hint off the tools that cannot be steps", () => {
    for (const name of ["status", "screenshot", "list_apps"]) {
      expect(tool(name).description).not.toContain("batch");
    }
  });
});

describe.skipIf(process.platform === "win32")("retired phone MCP stdio surface", () => {
  let home: string;
  let proxy: ChildProcess;
  const waiting = new Map<number, (response: any) => void>();
  let id = 0;
  const request = (method: string, params = {}) => new Promise<any>((resolve) => {
    waiting.set(++id, resolve);
    proxy.stdin!.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
  });

  beforeAll(() => {
    home = mkdtempSync(join(tmpdir(), "omb-retired-phone-"));
    const adb = join(home, "adb");
    writeFileSync(adb, '#!/bin/sh\necho invoked >> "' + join(home, "adb.log") + '"\nexit 1\n');
    chmodSync(adb, 0o755);
    proxy = spawn(process.execPath, [fileURLToPath(new URL("./phone-proxy.ts", import.meta.url))], {
      env: { ...process.env, OMB_ADB_PATH: adb, OMB_PHONE_SCREEN_ENABLED: "1", OMB_PHONE_TOKEN: "legacy-token", PH_ANDROID_SERIAL: "FAKE123" },
      stdio: ["pipe", "pipe", "ignore"],
    });
    createInterface({ input: proxy.stdout! }).on("line", line => {
      const response = JSON.parse(line);
      waiting.get(response.id)?.(response);
      waiting.delete(response.id);
    });
  });
  afterAll(async () => {
    await waitForExit(proxy, { signal: "SIGTERM" });
    rmSync(home, { recursive: true, force: true });
  });

  it("initializes without advertising tools or instructions", async () => {
    const initialized = await request("initialize");
    expect(initialized.result.instructions ?? "").toBe("");
    const listed = await request("tools/list");
    expect(listed.result.tools).toEqual([]);
    expect(listed.result.instructions ?? "").toBe("");
    expect(existsSync(join(home, "adb.log"))).toBe(false);
  });

  it.each(TOOLS.map(tool => tool.name))("rejects a direct legacy %s call without starting adb", async (name) => {
    expect((await request("tools/call", { name, arguments: { serial: "FAKE123", text: "private" } })).result).toEqual({
      content: [{ type: "text", text: PHONE_AUTOMATION_DISABLED }], isError: true,
    });
    expect(existsSync(join(home, "adb.log"))).toBe(false);
  });
});
