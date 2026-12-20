import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { defineTool, type Conversation } from "../schemas";
import type { DemoTurn, SubagentSpec } from "..";
import { defineSubagentLimits } from "../limits";
import { missingSections, previousSections } from "../../tenders/prepare-bases";
import {
  readConversationTender,
  savePreparation,
} from "../../server/tender-store";
import { readTender, refused } from "./tender";
import { proposeClause, readClauses } from "./technical";

export async function prepareBases(chat: Conversation, signal: AbortSignal) {
  const draft = await readConversationTender(chat);
  if (!draft) return "Necesitas una Recompra en borrador.";
  const writes = missingSections(draft.data);
  if (!writes)
    return "Para redactar las Bases y Anexos, completa el Requerimiento y las Partidas.";
  if (!writes.length) return "Conservé las Bases y Anexos guardados.";
  try {
    await savePreparation(chat, draft, { part: "draft", writes }, signal);
    return (
      "Preparé el borrador de Bases y Anexos desde el Requerimiento y las cláusulas citadas de la Licitación anterior. Conservé las secciones que ya tenías." +
      incompleteNote(draft.data)
    );
  } catch (error) {
    return refused(error).rejected;
  }
}

function incompleteNote(data: Parameters<typeof previousSections>[0]) {
  const { incomplete } = previousSections(data);
  if (!incomplete.length) return "";
  return (
    " No usé estas secciones de la Licitación anterior: " +
    incomplete
      .map((entry) => "«" + entry.title + "» (" + entry.reason + ")")
      .join(", ") +
    ". Quedan por completar."
  );
}

// Demo mode stands in for the model choosing the bases writer: the reply comes
// from the same tool, never from a scripted result.
export const draftingDemo: DemoTurn = async (input, signal, emit) => {
  if (
    !/^(?:termina|completa|prepara|redacta)\s+las\s+bases\b/iu.test(
      input.text.trim(),
    )
  )
    return;
  if (input.files.some((file) => file.name === "apu.txt")) return;
  emit({ type: "activity", label: "bases-writer · draftSections" });
  const text = await prepareBases(
    { id: input.conversationId, ownerId: input.ownerId },
    signal,
  );
  return { text, refs: [] };
};

const draftSections = defineTool({
  name: "draftSections",
  description:
    "Fill only missing Bases, requisites, criteria, annexes and technical offer sections from the registered requirement and items.",
  input: z.strictObject({}),
  output: z.string(),
  execute: (_, context) => {
    if (
      context.caller.agent !== "kai" ||
      context.caller.subagent !== "bases-writer"
    )
      throw new Error("Acceso denegado.");
    return prepareBases(context.conversation, context.signal);
  },
});
export const basesWriter: SubagentSpec<"bases-writer"> = {
  name: "bases-writer",
  description:
    "Draft missing sections from the current requirement without waiting for price reviews, or suggest a revision to one existing technical clause.",
  instructions: readFileSync(
    join(process.cwd(), "src/profile/kai/bases-writer.md"),
    "utf8",
  ),
  tools: [draftSections, readTender, readClauses, proposeClause],
  limits: defineSubagentLimits(),
};
