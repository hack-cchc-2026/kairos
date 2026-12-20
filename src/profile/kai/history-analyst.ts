import type { DocumentText } from "../../shared/contracts";
import type { Need, Question } from "../../tenders/history";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { SubagentSpec } from "..";
import { defineSubagentLimits } from "../limits";
import { defineTool } from "../schemas";
import {
  readConversationTender,
  writeConversationTender,
} from "../../server/tender-store";
import { buyerRoles } from "../../tenders/schema";
import {
  convert,
  interviewQuestions,
  type Work,
} from "../../tenders/repurchase";
import {
  conflicting,
  dimensions,
  fact,
  maxFacts,
  reconstruct,
} from "../../tenders/history";
import { readTender, refusal, refused, writerOf } from "./tender";
import { withStatements } from "../../tenders/demo-statements";

const role = z.enum(buyerRoles);
const reconstructionInput = z.object({
  facts: z.array(fact).max(maxFacts),
  includeStatedFacts: z.boolean().optional(),
});

function factsForRebuild(
  input: z.infer<typeof reconstructionInput>,
  files: DocumentText[],
  code: string,
) {
  if (!input.includeStatedFacts) return input.facts;
  const foreign = new Set(conflicting(files, code).map((file) => file.id));
  const own = files.filter((file) => !foreign.has(file.id));
  return reconstructionInput.shape.facts.parse(
    withStatements(input.facts, own),
  );
}

export const reconstructTender = defineTool({
  name: "reconstructTender",
  description:
    "Record the previous tender's data in this conversation's draft tender. Set includeStatedFacts to true to reuse all labelled facts from readStatedFacts. Send only additional facts with path, value and exact page citation in facts. Use an empty array when there are no additions. Omit the flag for a rebuild from the supplied facts alone. The server keeps a fact only if the quote is on that page and the document states the registered tender's code and no other tender code on any page, apart from the code of a labelled antecedent such as 'Licitación antecedente 1: «2560-29-LP25»'. That code only keeps the document: no datum but an antecedent's own code, outcome and bidders counts from a page that names an earlier tender or holds another tender code. A document that states no tender code gives no fact, and neither does a document that states another code anywhere, or whose identity declaration after a marker such as 'Licitación pública ID:' holds a code the server cannot read. The server certifies no amount: each amount whose quote is on its page becomes an Abastecimiento Pendiente whose reason quotes that statement with its document and page. Show the quoted amount, ask Abastecimiento to confirm it and never certify an amount yourself. An amount the person confirmed comes from the registered need, which the server stores with its quoted page as a reference. It applies the registered need, writes requirement, previousTender, general, items, their page sources and the presupuesto disponible of the need, and returns the Pendientes with their roles, the questions KAI must ask and the files it set aside with the codes they state and whether a declared code was unreadable.",
  input: reconstructionInput,
  output: z.union([
    z.object({
      recorded: z.array(z.string()),
      pending: z.array(
        z.object({
          path: z.string(),
          role,
          reason: z.string(),
          placed: z.boolean(),
        }),
      ),
      unverified: z.array(z.string()),
      questions: z.array(
        z.object({ dimension: z.enum(dimensions), role, text: z.string() }),
      ),
      conflicts: z.array(
        z.object({
          name: z.string(),
          codes: z.array(z.string()),
          unreadable: z.boolean(),
        }),
      ),
    }),
    refusal,
  ]),
  execute: async (input, { caller, conversation, files }) => {
    const tender = await readConversationTender(conversation);

    if (!tender?.need)
      return {
        rejected: "KAI todavía no registró la necesidad de esta conversación.",
        issues: [],
      };

    const next = analyze(tender.need, files);
    const facts = factsForRebuild(input, files, tender.need.previousTender);
    const result = reconstruct({ need: tender.need, facts }, files);

    try {
      await writeConversationTender(
        conversation,
        writerOf(caller),
        result.writes,
        result.withheld,
        tender.need,
        next?.state,
      );
    } catch (error) {
      return refused(error);
    }

    return {
      recorded: result.writes.map((write) => write.part),
      pending: result.pending,
      unverified: result.unverified,
      questions: next?.questions ?? result.questions,
      conflicts: result.conflicts,
    };
  },
});

export const readStatedFacts = defineTool({
  name: "readStatedFacts",
  description:
    "Read in one step every labelled statement, such as «Plazo del contrato: 12 meses.», of the attachments that state the registered tender's code, as facts with their exact quote and page. It writes nothing. Set includeStatedFacts to true in reconstructTender to reuse them without copying. The server checks each one again.",
  input: z.object({}),
  output: z.object({ facts: z.array(fact) }),
  execute: async (_input, { conversation, files }) => {
    const code = (await readConversationTender(conversation))?.need
      ?.previousTender;
    if (!code) return { facts: [] };
    return {
      facts: factsForRebuild(
        { facts: [], includeStatedFacts: true },
        files,
        code,
      ),
    };
  },
});

export const historyAnalyst: SubagentSpec<"history-analyst"> = {
  name: "history-analyst",
  description:
    "Rebuilds the previous tender from its PDFs into the draft tender, with the page source of each datum, and returns the Pendientes with their roles and the questions about what changes. Register the need first.",
  instructions: readFileSync(
    join(process.cwd(), "src/profile/kai/history-analyst.md"),
    "utf8",
  ),
  tools: [
    "readPages",
    "searchPages",
    "cite",
    readTender,
    readStatedFacts,
    reconstructTender,
  ],
  limits: defineSubagentLimits({ maxModelCalls: 16, maxToolCalls: 24 }),
};

const dimensionByKey = {
  objective: "scope",
  removal: "scope",
  scope: "quantities",
  visit: "deadlines",
  budget: "budget",
} as const;
function analyze(need: Need, files: DocumentText[]) {
  const work = need.work;
  if (!work) return;
  const excluded = conflicting(files, need.previousTender);
  const foreign = new Set(excluded.map((f) => f.id));
  const state = convert(
    work,
    files.filter((f) => !foreign.has(f.id)),
    excluded.map(
      (f) =>
        f.name + " · archivo apartado por código ajeno, ausente o ilegible",
    ),
  );
  return { state, questions: nextQuestions(state) };
}

function nextQuestions(state: Work): Question[] {
  if (state.materialsOnly || state.asked || !state.blocks.length) return [];
  state.asked = true;
  return interviewQuestions
    .slice(1)
    .flatMap((q) =>
      state.answers[q.key] === undefined
        ? [{ dimension: dimensionByKey[q.key], role: q.role, text: q.question }]
        : [],
    );
}
