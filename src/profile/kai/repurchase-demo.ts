import type { DemoTurn } from "..";
import { noPaidCalls, type ToolContext } from "../schemas";
import {
  editReview,
  readConversationTender,
  readFicha,
} from "../../server/tender-store";
import { identityOf, tenderCode, type Need } from "../../tenders/history";
import { readStatements } from "../../tenders/demo-statements";
import {
  interviewQuestions,
  segment,
  type Work,
  type ReviewEdit,
  type ReviewView,
} from "../../tenders/repurchase";
import { datesIn, statedNumbers } from "../../tenders/stated";
import type { Citation, DocumentText } from "../../shared/contracts";
import { registerNeed } from "./tender";
import { reconstructTender } from "./history-analyst";

const objective = interviewQuestions[0].question;
const changeQuestion =
  "¿Qué te gustaría mantener o cambiar de la licitación anterior?";
const reply = (text: string, refs: Citation[] = []) => ({ text, refs });
const open =
  /limpieza (?:de (?:las )?quebradas|del cauce)|volver a licitar la limpieza/i;
const keep =
  /mantén la limpieza del cauce,? pero esta vez excluye el retiro de árboles/i;
function uniqueCode(files: DocumentText[]) {
  const codes = new Set(files.flatMap((file) => identityOf(file).codes));
  if (codes.size === 1) return [...codes][0];
}
function scopeChange(prior: Need | null | undefined, previousTender: string) {
  const changes = (prior?.changes ?? []).filter((c) => c.dimension !== "scope");
  return {
    previousTender,
    changes: [...changes, { dimension: "scope", value: "Limpieza del cauce" }],
    exclusions: ["Retiro de árboles"],
    confirmed: prior?.confirmed,
  };
}
function answerScope(message: string, a: Work["answers"]) {
  if (
    /^(?:no[,.!]? (?:incluyas|incluir) el retiro|excluye el retiro)|se excluye el retiro/i.test(
      message,
    )
  )
    a.removal = "Excluir";
  if (/^(?:sí[,.!]? )?incluye el retiro/i.test(message)) a.removal = "Incluir";
  const scope = /tramos? [a-z](?:\s*(?:,|y)\s*[a-z])*\b/i.exec(message);
  if (scope && !/ de \d+.* a \d+/.test(message))
    a.scope = "T" + scope[0].slice(1);
}
const budget =
  /^presupuesto(?: disponible)?\s*(?:de|:)?\s*\$?(\d{1,3}(?:\.\d{3})+|\d+)(?: pesos| CLP)?[.!]?\s*$/i;
function answerDates(message: string, a: Work["answers"]) {
  const date = datesIn(message)[0];
  if (date && /visita/i.test(message)) a.visit = date.value;
  const digits = budget.exec(message);
  if (digits) a.budget = statedNumbers(digits[1])[0];
}
function rowRequest(state: Work, message: string) {
  const match =
    /^(?:kai,? )?(?:por favor,? )?(?:pasa|cambia|ajusta)(?:r)? (?:el )?tramo ([a-z]) de (\d+)\s*m? a (\d+)\s*m\b[.!]?$/i.exec(
      message,
    );
  if (!match) return [];
  const description = "Tramo " + match[1].toUpperCase();
  const rows = state.blocks.flatMap((b, index) => {
    const item = segment(b.current);
    if (item?.description !== description || item.quantity !== Number(match[2]))
      return [];
    return [{ index, current: description + " | " + match[3] + " m" }];
  });
  return rows.length === 1 ? rows : [];
}
function response(
  state: Work,
  message: string,
  afterOpening: boolean,
): ReviewEdit {
  const answers: Work["answers"] = {};
  if (
    afterOpening &&
    !/adjunto|por definir|reproces|reconstru|no sé|no tengo|\?|\d+-\d+-/i.test(
      message,
    )
  )
    answers.objective = message;
  answerScope(message, answers);
  answerDates(message, answers);
  return {
    revision: state.revision,
    answers,
    edits: rowRequest(state, message),
  };
}
function report(review: ReviewView, questions: string[]) {
  const { pending, closed } = review.interview;
  const lines = [
    closed ? "Entrevista cerrada" : "Entrevista abierta",
    pending.length + " Pendientes de entrevista. Revisa la Ficha.",
  ];
  const refs: Citation[] = [];
  if (questions.length) {
    for (const b of review.blocks) {
      if (!b.historical) continue;
      lines.push(
        b.historical + " · " + b.source.name + " · pág. " + b.source.page,
      );
      refs.push(b.source);
    }
  }
  return reply([...lines, ...review.warnings, ...questions].join("\n"), refs);
}
async function rebuild(context: ToolContext) {
  const facts = readStatements(context.files);
  const result = await reconstructTender.run({ facts }, context);
  if ("rejected" in result) return reply(result.rejected);
  const review = (await readFicha(context.conversation.id))?.review;
  if (review && !review.materialsOnly)
    return report(
      review,
      result.questions.map((q) => q.text),
    );
  return reply(
    [
      "Actualicé el Requerimiento.",
      ...result.questions.map((q) => q.text),
    ].join("\n"),
  );
}
async function register(
  message: string,
  stored: Need | null | undefined,
  context: ToolContext,
  opening: boolean,
) {
  const code = priorCode(message, stored, context.files);
  if (!code) return missingCode(opening);
  const change = keep.test(message);
  const need = change
    ? scopeChange(stored, code)
    : { previousTender: code, changes: [], guided: true };
  const result = await registerNeed.run(need, context);
  if ("rejected" in result) return reply(result.rejected);
  if (!change) return startInterview(opening, context);
}
function priorCode(
  message: string,
  stored: Need | null | undefined,
  files: DocumentText[],
) {
  return (
    tenderCode.exec(message)?.[0] ?? stored?.previousTender ?? uniqueCode(files)
  );
}
function missingCode(opening: boolean) {
  return reply(
    (opening ? "" : objective + "\n") +
      "Indica el código de la Licitación anterior junto con los archivos.",
  );
}
async function startInterview(opening: boolean, context: ToolContext) {
  if (opening) return;
  if (!context.files.length) return reply(objective);
  const result = await reconstructTender.run(
    { facts: [], includeStatedFacts: true },
    { ...context, caller: { agent: "kai", subagent: "history-analyst" } },
  );
  if ("rejected" in result) return reply(result.rejected);
  return questionForDraft(context);
}
async function questionForDraft(context: ToolContext) {
  const saved = await readConversationTender(context.conversation);
  const source = saved?.data.sources?.["requirement.objective"];
  if (source) return reply(changeQuestion, [source]);
  return reply(objective);
}
const interested = (input: Parameters<DemoTurn>[0]) =>
  open.test(input.text) ||
  budget.test(input.text) ||
  input.history.some(
    (m) =>
      m.text.includes(objective) ||
      m.text.includes(changeQuestion) ||
      /Entrevista (?:abierta|cerrada)|Actualicé el Requerimiento/i.test(m.text),
  );
export const repurchaseDemo: DemoTurn = async (input, signal, emit) => {
  if (!interested(input)) return;
  const conversation = { id: input.conversationId, ownerId: input.ownerId };
  const context = {
    caller: { agent: "kai", subagent: null },
    signal,
    conversation,
    files: input.files,
    paid: noPaidCalls,
  } satisfies ToolContext;
  let stored = (await readConversationTender(conversation))?.need;
  const opening = input.history.at(-1)?.text.includes(objective) ?? false;
  if (!applies(input.text, stored, opening)) return;
  if (shouldRegister(input.text, stored)) {
    emit({ type: "activity", label: "registerNeed" });
    const result = await register(input.text, stored, context, opening);
    if (result) return result;
    stored = (await readConversationTender(conversation))?.need;
  }
  const saved = await reviewResponse(stored, input.text, opening, context);
  if (saved) return saved;
  emit({ type: "activity", label: "history-analyst · reconstructTender" });
  return rebuild({
    ...context,
    caller: { agent: "kai", subagent: "history-analyst" },
  });
};
function applies(
  message: string,
  stored: Need | null | undefined,
  opening: boolean,
) {
  return (
    open.test(message) || opening || !!stored?.work || !!stored?.exclusions
  );
}
function shouldRegister(message: string, stored: Need | null | undefined) {
  if (keep.test(message)) return true;
  const code = tenderCode.exec(message)?.[0];
  if (code && code !== stored?.previousTender) return true;
  return !stored?.work && !stored?.exclusions;
}
async function reviewResponse(
  need: Need | null | undefined,
  message: string,
  opening: boolean,
  context: ToolContext,
) {
  if (!need?.work) return;
  const edit = response(need.work, message, opening);
  if (edit.edits.length || Object.keys(edit.answers).length)
    await editReview(context.conversation, edit);
  if (!context.files.length)
    return reply(
      "Adjunta los antecedentes de la Licitación anterior para continuar.",
    );
}
