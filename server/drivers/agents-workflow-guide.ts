import { READ_ONLY_ANNOTATIONS } from "../agent-tool-policy.ts";
import { MEMORY_ROUTING_GUIDANCE, REMEMBER_AND_FORGET } from "../workspace.ts";
import { LEARN_RULES_PROMPT, PROFILE_PROMPT, THREADS_PROMPT, TRIGGER_PROMPT, WIDGET_PROMPT } from "../system-prompt.ts";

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
  description: "Read workflow instructions or a full tool schema. For topic=tool use its name; for topic=find give a short query. Does not execute tools.",
  inputSchema: { type: "object", properties: { topic: { type: "string", enum: [...Object.keys(guides), "tool", "find"] }, name: { type: "string", maxLength: 100 }, query: { type: "string", maxLength: 200 } }, required: ["topic"], additionalProperties: false },
  annotations: READ_ONLY_ANNOTATIONS,
};

export function readWorkflowGuide(topic: unknown): { text: string; isError?: true } {
  if (typeof topic !== "string" || !Object.hasOwn(guides, topic)) {
    return { text: "Unknown workflow guide topic.", isError: true };
  }
  return { text: guides[topic as keyof typeof guides].trim() };
}
