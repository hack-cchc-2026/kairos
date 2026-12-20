import { z } from "zod";
import { planSnapshot } from "../work-plan";
import { readPlan } from "./work-plan";
import { defineTool } from "../schemas";
import type { Caller } from "../schemas";
import { problemIn } from "../../server/files";
import {
  readConversationTender,
  registerConversationNeed,
  writeConversationTender,
} from "../../server/tender-store";
import { tenderPartNames, type Writer } from "../../shared/writers";
import {
  awaitingRebuild,
  dimensions,
  need,
  notSaved,
} from "../../tenders/history";
import { Rejected } from "../../tenders/rules";
import {
  tenderDocument,
  tenderStatuses,
  tenderWrite,
} from "../../tenders/schema";

export const writerOf = (caller: Caller): Writer =>
  caller.subagent ?? caller.agent;

export const refusal = z.object({
  rejected: z.string(),
  issues: z.array(z.object({ path: z.string(), message: z.string() })),
});

export function refused(error: unknown) {
  const problem = problemIn(error);

  if (!problem || problem.status === 403) throw error;

  return {
    rejected: problem.message,
    issues: problem instanceof Rejected ? problem.issues : [],
  };
}

export const registerNeed = defineTool({
  name: "registerNeed",
  description:
    "Use guided=true only for a requested interview without recovered documents. For a saved need with work.materialsOnly, keep the existing objective and register only the buyer's changes alongside earlier decisions. Never send work or corrections. Include explicit exclusions under exclusions and the remaining scope under changes. Register the need of this conversation's recompra: the previous tender's code and each dimension the person says changes (scope, quantities, deadlines, budget), with the new value when the person gave it, and under confirmed each amount of the previous tender the person confirmed or corrected, with its datum path, its value in whole CLP and the quote: the exact words of the person's own message in this conversation that state that amount and no other number. Only the person confirms an amount: the server refuses the whole need, and keeps the amount pending, when no message of the person holds the quote, when that message writes an amount with a scale such as millones, mil or MM, with UF or UTM, with another currency or with a word right after it other than pesos, CLP, IVA incluido, impuestos incluidos or y, or when the quote states another amount. Ask the person to write each amount with all its digits, such as «Confirmo $500.000.000». It stores each confirmed amount in the draft at once, and an amount the need no longer confirms becomes a Pendiente again. A changed contract length in months is stored in the draft at once when the draft holds its general part, and it drops that datum's PDF page. A changed scope or quantity is not stored in the draft yet. awaitingRebuild lists each change the draft does not hold until history-analyst rebuilds the draft, so never tell the person it is saved while it is listed; notSaved says so in words and must be relayed. Register a deadline only when the person states its new number of months; a negation such as «no cambies nada más» changes nothing. The first call creates the draft tender. Call it again with the full need when the person answers.",
  input: need.omit({ work: true, corrections: true }),
  output: z.union([
    z.object({
      tenderId: z.string(),
      awaitingRebuild: z.array(z.enum(dimensions)),
      notSaved: z.string().optional(),
    }),
    refusal,
  ]),
  execute: async (value, { conversation }) => {
    try {
      const row = await registerConversationNeed(conversation, value);
      const awaiting = awaitingRebuild(row.data, row.need ?? value);

      return {
        tenderId: row.id,
        awaitingRebuild: awaiting,
        notSaved: notSaved(row.data, awaiting),
      };
    } catch (error) {
      if (problemIn(error)?.status !== 422) throw error;

      return refused(error);
    }
  },
});

const reportedNeed = need
  .omit({ corrections: true })
  .strip()
  .transform((value) => {
    const work = value.work;
    if (!work) return value;
    const blocks = work.blocks.filter(
      (block) =>
        block.current !== block.source.quote || block.decisions.length > 0,
    );
    return { ...value, work: { ...work, blocks } };
  });

export const readTender = defineTool({
  name: "readTender",
  description:
    "Read the saved work plan and this conversation's draft tender: its status, the registered need and every part written so far, with the page source of each reconstructed datum. Editable sources include only changed passages and recorded decisions. Use searchPages or readPages for original text. Returns tender null before the need is registered.",
  input: z.object({}),
  output: z.object({
    plan: planSnapshot.optional(),
    tender: z
      .object({
        status: z.enum(tenderStatuses),
        need: reportedNeed.nullable(),
        data: tenderDocument,
      })
      .nullable(),
  }),
  execute: async (_, { conversation, caller }) => {
    const tender = await readConversationTender(conversation);
    if (!tender) return { tender: null };
    return {
      plan: caller.subagent ? undefined : await readPlan(conversation),
      tender: {
        status: tender.status,
        need: tender.need,
        data: tender.data,
      },
    };
  },
});

const reconstructionOnly: ReadonlySet<Writer> = new Set(["history-analyst"]);

export const writeTender = defineTool({
  name: "writeTender",
  description:
    "Replace one part of this conversation's draft tender with a complete value. The server accepts only the parts your role writes and refuses a published tender.",
  input: z.object({ write: tenderWrite }),
  output: z.union([z.object({ written: z.enum(tenderPartNames) }), refusal]),
  execute: async ({ write }, { caller, conversation }) => {
    const writer = writerOf(caller);

    if (reconstructionOnly.has(writer))
      throw new Rejected(403, writer + " escribe solo con reconstructTender.");

    try {
      await writeConversationTender(conversation, writer, [write]);

      return { written: write.part };
    } catch (error) {
      return refused(error);
    }
  },
});
