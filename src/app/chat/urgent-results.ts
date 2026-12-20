import type { Thread } from "@/shared/contracts";
import type { UrgentCard } from "./urgent-actions-view";

export const actionGroups = ["inputs", "proposals", "decisions"] as const;
export type ActionGroup = (typeof actionGroups)[number];
export type ActionResult =
  | { kind: "saved"; message: string; needsRefresh?: boolean }
  | { kind: "error"; message: string }
  | { kind: "requested" | "kai"; messageId: string };

export type Receipt = Pick<UrgentCard, "key" | "title" | "role"> & {
  group: ActionGroup;
  result: ActionResult;
};

export function recoverKaiResult(
  result: ActionResult,
  messages: Thread["messages"],
  status: Thread["status"],
): ActionResult {
  if (result.kind !== "requested") return result;
  const index = messages.findIndex(({ id }) => id === result.messageId);
  if (index === -1) return result;
  const next = messages[index + 1];
  if (next?.role === "assistant") return { kind: "kai", messageId: next.id };
  if (!next && status === "running") return result;
  return {
    kind: "error",
    message: "KAI no dejó una respuesta para esta solicitud.",
  };
}
