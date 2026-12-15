import { READ_ONLY_ANNOTATIONS } from "../agent-tool-policy.ts";
import { MEMORY_ROUTING_GUIDANCE, REMEMBER_AND_FORGET } from "../workspace.ts";
import { LEARN_RULES_PROMPT, PROFILE_PROMPT, THREADS_PROMPT, TRIGGER_PROMPT, WIDGET_PROMPT } from "../system-prompt.ts";
import { AUTOMATION_GUIDE_INDEX, automationGuide } from "./automation-guide.ts";

export const WORKFLOW_GUIDE_TOOL = "workflow_guide";

const guides = Object.freeze({
  automations: TRIGGER_PROMPT,
  profile: PROFILE_PROMPT,
  memory: MEMORY_ROUTING_GUIDANCE.replace("<topicDir>", "the topic directory in your prompt") + REMEMBER_AND_FORGET,
  skills: LEARN_RULES_PROMPT,
  threads: THREADS_PROMPT,
  widgets: WIDGET_PROMPT,
});

export const WORKFLOW_GUIDE_DEFINITION = {
  name: WORKFLOW_GUIDE_TOOL,
  description: "Read workflow instructions. For automations pass one action (e.g. pause or schedule). Use topic=tool with a name to load a tool, or topic=find with a query. Does not execute other tools.",
  inputSchema: { type: "object", properties: { topic: { type: "string", enum: [...Object.keys(guides), "tool", "find"] }, name: { type: "string", maxLength: 100 }, query: { type: "string", maxLength: 200 }, action: { type: "string", maxLength: 40 } }, required: ["topic"], additionalProperties: false },
  annotations: READ_ONLY_ANNOTATIONS,
};

export function readWorkflowGuide(topic: unknown, action?: unknown): { text: string; isError?: true } {
  if (topic === "automations" && action !== "reference") {
    if (action === undefined) return { text: AUTOMATION_GUIDE_INDEX };
    const selected = automationGuide(action);
    return selected ? { text: selected.text } : { text: AUTOMATION_GUIDE_INDEX, isError: true };
  }
  if (typeof topic !== "string" || !Object.hasOwn(guides, topic)) {
    return { text: "Unknown workflow guide topic.", isError: true };
  }
  return { text: guides[topic as keyof typeof guides].trim() };
}
