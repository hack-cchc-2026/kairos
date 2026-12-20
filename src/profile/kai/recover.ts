import type { DemoTurn } from "..";
import { noPaidCalls } from "../schemas";
import { registerConversationNeed } from "../../server/tender-store";
import { startWork, interviewQuestions } from "../../tenders/repurchase";
import { identityOf } from "../../tenders/history";
import type { DocumentText } from "../../shared/contracts";
import { reconstructTender } from "./history-analyst";

function previousCode(files: DocumentText[]) {
  const codes = new Set(files.flatMap((file) => identityOf(file).codes));
  if (codes.size === 1) return [...codes][0];
}

function recoveredReply(
  previousTender: string,
  count: number,
  guided: boolean,
) {
  const copies =
    count === 1 ? "1 documento editable" : count + " documentos editables";
  const question = guided
    ? interviewQuestions[0].question
    : "¿Qué quieres cambiar para la nueva licitación?";
  return {
    text:
      "Recuperé " +
      copies +
      " de la licitación " +
      previousTender +
      ". Puedes revisarlos en el árbol de documentos. Las fechas y los montos anteriores quedan como referencia.\n\n" +
      question,
    refs: [],
  };
}

export const recoverTender: DemoTurn = async (input, signal, emit) => {
  if (!input.recovered) return;
  const { files } = input;
  const previousTender = previousCode(files);
  if (!previousTender) return;
  const conversation = { id: input.conversationId, ownerId: input.ownerId };
  const guided = /\bquebradas?\b/iu.test(input.text);
  emit({ type: "activity", label: "registerNeed" });
  await registerConversationNeed(conversation, {
    previousTender,
    changes: [],
    guided,
    work: guided ? startWork() : { ...startWork(), materialsOnly: true },
  });
  emit({ type: "activity", label: "history-analyst · reconstructTender" });
  const result = await reconstructTender.run(
    { facts: [], includeStatedFacts: true },
    {
      signal,
      caller: { agent: "kai", subagent: "history-analyst" },
      conversation,
      files,
      paid: noPaidCalls,
    },
  );
  if ("rejected" in result) return { text: result.rejected, refs: [] };
  const count = files.length - result.conflicts.length;
  return recoveredReply(previousTender, count, guided);
};
