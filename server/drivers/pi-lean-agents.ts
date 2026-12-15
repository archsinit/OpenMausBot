import { automationGuide } from "./automation-guide.ts";

const WORKFLOW_GUIDE_TOOL = "workflow_guide";

interface ActiveTools {
  getActiveTools?(): string[];
  setActiveTools?(names: string[]): void;
}

const EAGER = new Set([WORKFLOW_GUIDE_TOOL, "find_tool", "use_tool"]);

export const PI_LEAN_GUIDELINE =
  "For an OpenMausBot tool that is not listed, use agents_workflow_guide with topic=tool and its name to load it. If the name is unknown, use topic=find with a short query. Then call the tool directly by its shown name.";

export function piLeanAgents(api: ActiveTools, enabled: boolean) {
  const names = new Map<string, string>();
  const byRegisteredName = new Map<string, string>();
  const open = new Set<string>();
  const canDefer = enabled && typeof api.getActiveTools === "function" && typeof api.setActiveTools === "function";
  let guideListed = false;
  const activateNamed = (name: string): string | undefined => {
    if (!guideListed) return;
    const registered = byRegisteredName.has(name) ? name : names.get(name);
    if (!registered) return;
    const active = api.getActiveTools!();
    if (!active.includes(registered)) api.setActiveTools!([...active, registered]);
    if (!api.getActiveTools!().includes(registered)) return;
    open.add(registered);
    return registered;
  };
  return {
    tracked(server: string, tool: string, registered: string) {
      if (!canDefer || server !== "agents") return;
      if (tool === WORKFLOW_GUIDE_TOOL) guideListed = true;
      if (!EAGER.has(tool)) {
        names.set(tool, registered);
        byRegisteredName.set(registered, tool);
      }
    },
    reset() {
      if (!guideListed || !names.size) return;
      const active = api.getActiveTools!();
      const next = active.filter(name => !byRegisteredName.has(name));
      if (next.length !== active.length) api.setActiveTools!(next);
      open.clear();
    },
    guideInput(input: unknown): unknown {
      if (!guideListed || !input || typeof input !== "object") return input;
      const { topic, name } = input as { topic?: unknown; name?: unknown };
      const canonical = topic === "tool" && typeof name === "string" ? byRegisteredName.get(name) : undefined;
      return canonical ? { ...input, name: canonical } : input;
    },
    activate(input: unknown): string | undefined {
      if (!guideListed || !input || typeof input !== "object") return;
      const { topic, name } = input as { topic?: unknown; name?: unknown };
      if (topic !== "tool" || typeof name !== "string") return;
      return activateNamed(name);
    },
    activateWorkflow(input: unknown): string[] {
      if (!guideListed || !input || typeof input !== "object") return [];
      const { topic, action } = input as { topic?: unknown; action?: unknown };
      const selected = topic === "automations" ? automationGuide(action) : undefined;
      return selected?.tools.flatMap(name => {
        const registered = activateNamed(name);
        return registered ? [registered] : [];
      }) ?? [];
    },
    isDeferred(name: string): boolean {
      return guideListed && !open.has(name) && byRegisteredName.has(name);
    },
  };
}
