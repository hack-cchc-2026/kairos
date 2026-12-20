import type { AgentLimits, SubagentLimits } from "./limits";
import type { ToolSpec } from "./schemas";
import type { Emit, Input, Result } from "../server/agent";
import {
  agentByRole,
  agents,
  type AgentId,
  type Role,
  type SubagentId,
  type SubagentOf,
} from "../shared/agents";
import { kai } from "./kai";
import { bob } from "./bob";
export { defineTool } from "./schemas";

export const sharedTools = ["readPages", "searchPages", "cite"] as const;
export type SharedTool = (typeof sharedTools)[number];
const engineTools = [
  ...sharedTools,
  "createDocument",
  "reviseDocument",
  "delegate",
];

export type SubagentSpec<N extends SubagentId = SubagentId> = {
  name: N;
  description: string;
  instructions: string;
  fixedTask?: string;
  tools: readonly (SharedTool | ToolSpec)[];
  limits: SubagentLimits;
};
export type DemoTurn = (
  input: Input,
  signal: AbortSignal,
  emit: Emit,
) => Promise<Omit<Result, "draft"> | undefined>;
export type AgentProfile<A extends AgentId = AgentId> = {
  id: A;
  name: (typeof agents)[A]["name"];
  instructions: string;
  tools: ToolSpec[];
  subagents: SubagentSpec<SubagentOf<A>>[];
  limits: AgentLimits;
  command?: DemoTurn;
  demo?: DemoTurn;
};

export function toolName(tool: SharedTool | ToolSpec) {
  return typeof tool === "string" ? tool : tool.name;
}
function unique(names: string[], label: string) {
  const seen = new Set<string>();
  for (const name of names) {
    if (seen.has(name)) throw new Error("Duplicate " + label + ": " + name);
    seen.add(name);
  }
}
export function checkProfile<P extends AgentProfile>(profile: P) {
  unique(
    [...engineTools, ...profile.tools.map((tool) => tool.name)],
    "tool name",
  );
  unique(
    profile.subagents.map((spec) => spec.name),
    "subagent",
  );
  for (const spec of profile.subagents) {
    const own = spec.tools.filter((tool) => typeof tool !== "string");
    if (own.some((tool) => engineTools.includes(tool.name)))
      throw new Error("Subagent tool shadows an engine tool: " + spec.name);
    unique(spec.tools.map(toolName), "tool name in " + spec.name);
  }
  return profile;
}

export const profiles: { [A in AgentId]: AgentProfile<A> } = {
  kai: checkProfile(kai),
  bob: checkProfile(bob),
};
export function profileFor(role: Role): AgentProfile {
  return profiles[agentByRole[role]];
}
