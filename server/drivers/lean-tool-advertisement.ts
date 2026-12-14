import type { Json } from "./agents-client.ts";
import { WORKFLOW_GUIDE_TOOL } from "./agents-workflow-guide.ts";

export const LEAN_AGENT_TOOLS_ENV = "OMB_LEAN_AGENT_TOOLS";

export function withLeanAgentTools<T extends { env?: Record<string, string> }>(server: T, scoped: boolean): T {
  return scoped ? server : { ...server, env: { ...server.env, [LEAN_AGENT_TOOLS_ENV]: "1" } };
}

type Tool = { name: string; description: string; inputSchema: unknown; annotations?: unknown };

export function leanAgentTool<T extends Tool>(tool: T): T {
  if (tool.name === WORKFLOW_GUIDE_TOOL) return tool;
  if (!tool.inputSchema || typeof tool.inputSchema !== "object") return tool;
  const schema = tool.inputSchema as Json;
  if (schema.type !== "object" || !schema.properties || typeof schema.properties !== "object") return tool;
  const thinField = (field: unknown, depth = 0): Json => {
    const node = field && typeof field === "object" ? field as Json : {};
    if (node.type === "array") return { type: "array", items: depth < 2 ? thinField(node.items, depth + 1) : {} };
    return typeof node.type === "string" ? { type: node.type } : {};
  };
  const required = Array.isArray(schema.required) ? schema.required : [];
  const properties = Object.fromEntries(Object.entries(schema.properties as Json).map(([key, field]) => [key, required.includes(key) || key === "action" ? thinField(field) : {}]));
  const inputSchema = { type: "object", properties, ...(required.length ? { required } : {}), ...(schema.additionalProperties === false ? { additionalProperties: false } : {}) };
  const first = tool.description.split(/(?<=[.!?])\s/, 1)[0] ?? "";
  const words = first.match(/^.{1,36}(?=\s|$)/)?.[0] ?? first.slice(0, 36);
  const description = words === first ? first : `${words}…`;
  return { ...tool, inputSchema, description };
}
