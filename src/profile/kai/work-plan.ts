import type { DemoTurn } from "..";
import type { Conversation } from "../schemas";
import { readThread } from "../../server/store";
import { technicalView } from "../../server/technical-store";
import { Rejected } from "../../tenders/rules";
import { workspaceOf } from "../../workspace/workspace";
import { planQuestion, planSnapshot, planSummary } from "../work-plan";

async function review(chat: Conversation) {
  try {
    return await technicalView(chat);
  } catch (error) {
    if (error instanceof Rejected) return null;
    throw error;
  }
}

// Use the same account-scoped inputs as the buyer's workspace, without sending
// the conversation or the text of its documents back to the model.
export async function readPlan(chat: Conversation) {
  const { authorize } = await import("../../server/access");
  await authorize(chat.ownerId, chat.id);
  const thread = await readThread(chat.id);
  const technical = thread.tender?.technicalConversation
    ? await review(chat)
    : null;
  const { stages } = workspaceOf({
    agent: "KAI",
    title: thread.title,
    thread,
    technical,
    offer: null,
  });
  return planSnapshot.parse(stages);
}

export const workPlanCommand: DemoTurn = async (input, signal) => {
  if (!planQuestion.test(input.text.trim())) return;
  signal.throwIfAborted();
  const plan = await readPlan({
    id: input.conversationId,
    ownerId: input.ownerId,
  });
  return { text: planSummary(plan, false), refs: [] };
};
