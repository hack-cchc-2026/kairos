export const roles = ["buyer", "supplier"] as const;
export type Role = (typeof roles)[number];

export const roleLabels: Record<Role, string> = {
  buyer: "Comprador",
  supplier: "Proveedor",
};

export const agents = {
  kai: {
    name: "KAI",
    subagents: [
      "history-analyst",
      "budget-estimator",
      "bases-writer",
      "consistency-reviewer",
    ],
  },
  bob: {
    name: "Bob",
    subagents: [
      "legal-analyst",
      "financial-analyst",
      "technical-analyst",
      "buyer-advocate",
      "bidder-advocate",
    ],
  },
} as const;
export type AgentId = keyof typeof agents;
export type SubagentOf<A extends AgentId> =
  (typeof agents)[A]["subagents"][number];
export type SubagentId = SubagentOf<AgentId>;

export const agentByRole = {
  buyer: "kai",
  supplier: "bob",
} as const satisfies Record<Role, AgentId>;
