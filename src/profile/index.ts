import { readFileSync } from "node:fs";
import { join } from "node:path";
import { defineLimits, type AgentLimits } from "./limits";
import { tools } from "./tools";
import type { ToolSpec } from "./schemas";
export { defineTool } from "./schemas";
export type AgentProfile = {
  instructions: string;
  tools: ToolSpec[];
  limits: AgentLimits;
};
const names = [
  "readPages",
  "createDraft",
  "reviseDraft",
  "cite",
  ...tools.map((tool) => tool.name),
];
if (new Set(names).size !== names.length)
  throw new Error("Duplicate tool name");
export const profile: AgentProfile = {
  instructions: readFileSync(
    join(process.cwd(), "src/profile/instructions.md"),
    "utf8",
  ),
  tools,
  limits: defineLimits(),
};
