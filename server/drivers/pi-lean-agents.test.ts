import { describe, expect, it } from "vitest";
import { piLeanAgents } from "./pi-lean-agents.ts";

function fixture(enabled = true) {
  let active = ["read", "bash", "agents_workflow_guide", "agents_trigger_2", "agents_coordinate_bots", "ticktick_get_tasks"];
  const loader = piLeanAgents({ getActiveTools: () => [...active], setActiveTools: names => { active = names; } }, enabled);
  loader.tracked("agents", "workflow_guide", "agents_workflow_guide");
  loader.tracked("agents", "trigger", "agents_trigger_2");
  loader.tracked("agents", "coordinate_bots", "agents_coordinate_bots");
  loader.tracked("ticktick", "get_tasks", "ticktick_get_tasks");
  return { loader, active: () => active };
}

describe("Pi's direct OpenMausBot tool loading", () => {
  it("keeps native and other servers intact and loads only the requested original tool name until the next turn", () => {
    const { loader, active } = fixture();
    loader.reset();
    expect(active()).toEqual(["read", "bash", "agents_workflow_guide", "ticktick_get_tasks"]);
    expect(loader.isDeferred("agents_trigger_2")).toBe(true);
    expect(loader.activate({ topic: "find", name: "trigger" })).toBeUndefined();
    const call = { topic: "tool", name: "agents_trigger_2" };
    expect(loader.guideInput(call)).toEqual({ topic: "tool", name: "trigger" });
    expect(loader.activate(call)).toBe("agents_trigger_2");
    expect(active()).toContain("agents_trigger_2");
    expect(loader.isDeferred("agents_trigger_2")).toBe(false);
    expect(loader.isDeferred("agents_coordinate_bots")).toBe(true);
    expect(loader.activate({ topic: "tool", name: "publish_page" })).toBeUndefined();
    loader.reset();
    expect(active()).not.toContain("agents_trigger_2");
    expect(loader.isDeferred("agents_trigger_2")).toBe(true);
  });

  it("does nothing when disabled, or when there is no guide to recover tools", () => {
    const { loader, active } = fixture(false);
    loader.reset();
    expect(loader.activate({ topic: "tool", name: "trigger" })).toBeUndefined();
    expect(active()).toContain("agents_trigger_2");
    expect(loader.isDeferred("agents_trigger_2")).toBe(false);
    const noGuide = piLeanAgents({ getActiveTools: () => ["agents_trigger"], setActiveTools: () => { throw new Error("unexpected change"); } }, true);
    noGuide.tracked("agents", "trigger", "agents_trigger");
    expect(() => noGuide.reset()).not.toThrow();
  });
});
