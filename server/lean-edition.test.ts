import { describe, expect, it } from "vitest";
import { agentsMcp, agentsToolList } from "./drivers/agents-mcp.ts";
import { LEAN_AGENT_TOOLS_ENV } from "./drivers/lean-tool-advertisement.ts";
import { retiredProductRoute } from "./retired-product-surfaces.ts";
import { builtInBrowserEnabled } from "./config.ts";
import { usbPhoneTakeoverEnabled } from "./phone-screen/flag.ts";

const env = { OMB_BOT_ID: "fixture", [LEAN_AGENT_TOOLS_ENV]: "1" };

describe("lean edition", () => {
  it("keeps direct tool names, annotations and required fields while fetching full details on demand", async () => {
    const { available, listed } = agentsToolList(env);
    expect(listed.map((tool) => tool.name)).toEqual(available.map((tool) => tool.name));
    expect(Buffer.byteLength(JSON.stringify(listed))).toBeLessThan(Buffer.byteLength(JSON.stringify(available)) * 0.30);
    const name = "attach_file";
    const full = available.find((tool) => tool.name === name)!;
    const thin = listed.find((tool) => tool.name === name)!;
    expect("annotations" in thin ? thin.annotations : undefined).toEqual("annotations" in full ? full.annotations : undefined);
    expect((thin.inputSchema as { required: string[] }).required).toEqual((full.inputSchema as { required: string[] }).required);
    const mcp = agentsMcp(env);
    const read = (topic: string, name?: string) => mcp({ id: 1, method: "tools/call", params: { name: "workflow_guide", arguments: { topic, ...(name ? { name } : {}) } } });
    expect(await read("tool", name)).toMatchObject({ result: { content: [{ text: JSON.stringify(full) }], isError: false } });
    expect(await read("tool", `agents_${name}`)).toMatchObject({ result: { content: [{ text: JSON.stringify(full) }], isError: false } });
    const found = await mcp({ id: 1, method: "tools/call", params: { name: "workflow_guide", arguments: { topic: "find", query: "trigger" } } });
    expect(found).toMatchObject({ result: { content: [{ text: expect.stringContaining('"name":"trigger"') }], isError: false } });
    expect(await read("memory")).toMatchObject({ result: { content: [{ text: expect.stringContaining("memory_update") }], isError: false } });
    expect(await read("automations")).toMatchObject({ result: { content: [{ text: expect.stringContaining("Pick one automation action") }] } });
    const action = (action: string) => mcp({ id: 2, method: "tools/call", params: { name: "workflow_guide", arguments: { topic: "automations", action } } });
    const pause = await action("pause");
    expect(pause).toMatchObject({ result: { content: [{ text: expect.stringContaining("enabled=false and nextRunAt=null") }], isError: false } });
    expect(JSON.stringify(pause)).not.toMatch(/cron|webhook|calendar/);
    expect(await action("not-supported")).toMatchObject({ result: { isError: true } });
    expect(await read("tool", "publish_page")).toMatchObject({ result: { isError: true } });
    expect(await mcp({ id: 1, method: "tools/call", params: { name: "publish_page", arguments: {} } })).toMatchObject({ error: { code: -32602 } });
  });

  it("declines retired routes and tools even when old preferences ask for them", () => {
    expect(builtInBrowserEnabled({ features: { browser: true } } as Parameters<typeof builtInBrowserEnabled>[0])).toBe(false);
    expect(usbPhoneTakeoverEnabled({ features: { usbPhoneTakeover: true } })).toBe(false);
    for (const path of ["/api/bots/example/data/sheet", "/api/bots/example/browser/live", "/api/local-vm/create", "/api/internal/phone/mcp", "/api/internal/apps/publish", "/api/threads/t/messages/m/app/publish"]) {
      expect(retiredProductRoute(path), path).toBe(true);
    }
    for (const path of ["/api/bots", "/api/instances/codex", "/api/threads/t/messages/m/app/download", "/api/phone/push"]) {
      expect(retiredProductRoute(path), path).toBe(false);
    }
    const names = agentsToolList({ ...env, OMB_COMPUTER_SELECTION: "1", OMB_LOCAL_VM: "1", OMB_APP_HOSTING: "1", OMB_MEETINGS: "1" }).available.map((tool) => tool.name);
    expect(names).toContain("coordinate_bots");
    expect(names).not.toContain("vm_exec");
    expect(names).not.toContain("publish_app");
    expect(names).not.toContain("join_meeting");
  });
});
