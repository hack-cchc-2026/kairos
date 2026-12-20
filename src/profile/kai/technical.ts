import { z } from "zod";
import type { DemoTurn } from "..";
import { defineTool, noPaidCalls } from "../schemas";
import { recordTechnical, technicalView } from "../../server/technical-store";
import { proposal } from "../../tenders/technical-review";
import { Rejected } from "../../tenders/rules";
import { refusal, refused } from "./tender";

export const readClauses = defineTool({
  name: "readClauses",
  description:
    "Read the current technical clauses, revision and decisions. A rejected suggestion is not an obligation.",
  input: z.strictObject({}),
  output: z.union([
    refusal,
    z.object({
      revision: z.number(),
      clauses: z.array(
        z.object({
          id: z.string(),
          title: z.string(),
          wording: z.string().nullable(),
          editable: z.boolean(),
          pending: z.string().nullable(),
          history: z.array(
            z.object({ action: z.string(), proposal: z.string().nullable() }),
          ),
        }),
      ),
    }),
  ]),
  execute: async (_, context) => {
    try {
      return await technicalView(context.conversation);
    } catch (error) {
      return refused(error);
    }
  },
});

export const proposeClause = defineTool({
  name: "proposeClause",
  description:
    "Propose replacement wording for one existing technical clause at the revision from readClauses. Only the buyer may apply it.",
  input: proposal,
  output: z.union([refusal, z.object({ proposed: z.string() })]),
  execute: async (edit, { conversation, caller, runId, signal }) => {
    if (caller.agent !== "kai" || caller.subagent !== "bases-writer" || !runId)
      throw new Rejected(
        403,
        "Solo el redactor de Bases puede proponer cambios.",
      );
    try {
      await recordTechnical(conversation, {
        writer: "bases-writer",
        runId,
        signal,
        edit,
      });
      return { proposed: edit.clauseId };
    } catch (error) {
      return refused(error);
    }
  },
});
export const technicalDemo: DemoTurn = async (input, signal) => {
  const match = /^Actualizar Bases técnicas ([a-z0-9-]+):\s*(.+)$/iu.exec(
    input.text,
  );
  if (!match) return;
  const context = {
    conversation: { id: input.conversationId, ownerId: input.ownerId },
    caller: { agent: "kai", subagent: "bases-writer" } as const,
    runId: input.runId,
    files: input.files,
    signal,
    paid: noPaidCalls,
  };
  const current = await readClauses.run({}, context);
  if ("rejected" in current) return { text: current.rejected, refs: [] };
  const result = await proposeClause.run(
    { clauseId: match[1], text: match[2], baseRevision: current.revision },
    context,
  );
  return {
    text:
      "rejected" in result
        ? result.rejected
        : "Propuesta guardada. Revísala en Ficha → Bases técnicas.",
    refs: [],
  };
};
