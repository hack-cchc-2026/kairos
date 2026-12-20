import type { DemoTurn } from "..";
import type { Conversation } from "../schemas";
import { prepareBases } from "./prepare-bases";
import { count } from "../../workspace/common";
import { reviewTender } from "../../tenders/review";
import {
  readConversationTender,
  savePreparation,
} from "../../server/tender-store";
import { refused } from "./tender";

const asked = /^(?:vuelve a revisar|revisa)\s+la\s+licitaci[oó]n\b/iu;

// K17: the person's request always runs a new review of the current draft,
// even when nothing changed since the last one. The fixed rules replace the
// stored Hallazgos, so a finding that still holds appears once and a fixed
// one disappears. Only the rules decide what blocks.
export const reviewRequest: DemoTurn = async (input, signal) => {
  if (!asked.test(input.text.trim())) return;
  return reviewDraft(
    { id: input.conversationId, ownerId: input.ownerId },
    signal,
  );
};

const advance =
  /^(?:avanz[aá]|contin[uú][aá]|segu[ií]|sigue|completa|completá) hasta (?:la )?revisi[oó]n final[.!]?$/iu;

export const advanceToReview: DemoTurn = async (input, signal, emit) => {
  if (!advance.test(input.text.trim())) return;
  const chat = { id: input.conversationId, ownerId: input.ownerId };
  const saved = await readConversationTender(chat);
  // KAI must first delegate reconstruction when there is no previous tender.
  if (!saved?.data.previousTender) return;
  if (saved.status !== "draft")
    return { text: "La Licitación ya está publicada.", refs: [] };
  emit({ type: "activity", label: "bases-writer · draftSections" });
  const prepared = await prepareBases(chat, signal);
  signal.throwIfAborted();
  emit({ type: "activity", label: "consistency-reviewer" });
  const review = await reviewDraft(chat, signal);
  return {
    text: [
      prepared,
      review.text,
      "Abre Ficha → Revisión final para ver las observaciones y decidir los pendientes.",
    ].join("\n\n"),
    refs: [],
  };
};

async function reviewDraft(chat: Conversation, signal: AbortSignal) {
  const draft = await readConversationTender(chat);
  if (!draft || draft.status !== "draft")
    return { text: "Necesitas una Licitación en borrador.", refs: [] };
  const findings = reviewTender(draft.data, new Date());
  try {
    await savePreparation(
      chat,
      draft,
      { part: "findings", writes: [{ part: "findings", value: findings }] },
      signal,
    );
  } catch (error) {
    return { text: refused(error).rejected, refs: [] };
  }
  const blocking = findings.filter((f) => f.severity === "blocking");
  return {
    text: [
      "Revisé la Licitación de nuevo: " +
        count(blocking.length, "Hallazgo bloqueante", "Hallazgos bloqueantes") +
        " y " +
        count(
          findings.length - blocking.length,
          "advertencia",
          "advertencias",
        ) +
        ".",
      ...findings.map(
        (f) =>
          (f.severity === "blocking" ? "Bloquea: " : "Advierte: ") +
          f.description,
      ),
    ].join("\n"),
    refs: [],
  };
}
