import type { DemoTurn } from "..";
import { noPaidCalls } from "../schemas";
import {
  readConversationTender,
  registerConversationNeed,
} from "../../server/tender-store";
import { startWork } from "../../tenders/repurchase";
import { conflicting, identityOf } from "../../tenders/history";
import type { Citation, DocumentText } from "../../shared/contracts";
import type { Input } from "../../server/agent";
import { reconstructTender } from "./history-analyst";

function previousCode(files: DocumentText[]) {
  const codes = new Set(files.flatMap((file) => identityOf(file).codes));
  if (codes.size === 1) return [...codes][0];
}

function recoveredCode(
  recovered: NonNullable<Input["recovered"]>,
  files: DocumentText[],
) {
  switch (recovered.by) {
    case "choice":
      return recovered.code;
    case "wording":
      return previousCode(files);
  }
}

function recoveredReply(
  previousTender: string,
  count: number,
  files: DocumentText[],
  objective?: Citation,
) {
  const copies =
    count === 1 ? "1 documento editable" : count + " documentos editables";
  const name = files.find((file) => file.id === objective?.attachmentId)?.name;
  const kept =
    objective && name
      ? " Conservé el objetivo citado en " +
        name +
        ", pág. " +
        objective.page +
        "."
      : "";
  return {
    text:
      "Recuperé " +
      copies +
      " de la licitación " +
      previousTender +
      ". Puedes revisarlos en el árbol de documentos." +
      kept +
      " Las fechas y los montos anteriores quedan como referencia.\n\n¿Qué te gustaría modificar en la nueva licitación?",
    refs: objective ? [objective] : [],
  };
}

export const recoverTender: DemoTurn = async (input, signal, emit) => {
  if (!input.recovered) return;
  const { files } = input;
  const previousTender = recoveredCode(input.recovered, files);
  if (!previousTender) return;
  const usable = files.length - conflicting(files, previousTender).length;
  if (usable === 0)
    return {
      text:
        "No encontré documentos utilizables de la licitación " +
        previousTender +
        ". Adjunta sus bases y anexos para usarlos como base de la nueva licitación.",
      refs: [],
    };
  const conversation = { id: input.conversationId, ownerId: input.ownerId };
  emit({ type: "activity", label: "registerNeed" });
  await registerConversationNeed(conversation, {
    previousTender,
    changes: [],
    work: { ...startWork(), materialsOnly: true },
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
  const tender = await readConversationTender(conversation);
  return recoveredReply(
    previousTender,
    usable,
    files,
    tender?.data.sources?.["requirement.objective"],
  );
};
