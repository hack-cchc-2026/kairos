import type { Need } from "./history";
import { z } from "zod";
import { citation, type DocumentText } from "../shared/contracts";
import { day, money, pendingFor, text, type TenderDocument } from "./schema";
import { observations } from "./repurchase-controls";
import { datesIn } from "./stated";

export const interviewQuestions = [
  {
    key: "objective",
    role: "requester",
    label: "Objetivo",
    question: "¿Qué objetivo tiene la limpieza de quebradas en 2027?",
  },
  {
    key: "removal",
    role: "requester",
    label: "Retiro extraordinario",
    question:
      "¿Sigue incluido el retiro extraordinario por el aluvión de 2025?",
  },
  {
    key: "scope",
    role: "requester",
    label: "Tramos",
    question: "¿Qué tramos se van a limpiar esta vez?",
  },
  {
    key: "visit",
    role: "procurement",
    label: "Visita a terreno",
    question: "¿Para qué fecha se programa la nueva visita a terreno?",
  },
  {
    key: "budget",
    role: "finance",
    label: "Presupuesto disponible en pesos",
    question: "¿Cuál es el presupuesto disponible para 2027?",
  },
] as const;
const answers = z.strictObject({
  objective: text.max(1000).optional(),
  removal: z.enum(["Incluir", "Excluir"]).optional(),
  scope: text.max(1000).optional(),
  visit: day.optional(),
  budget: money.positive().optional(),
});
const decision = z.strictObject({
  id: text.max(50),
  status: z.enum(["accepted", "rejected"]),
});
const block = z.strictObject({
  source: citation.extend({ name: z.string(), line: z.int().nonnegative() }),
  current: text,
  decisions: z.array(decision),
});
export const work = z.strictObject({
  materialsOnly: z.literal(true).optional(),
  revision: z.int().positive(),
  answers,
  asked: z.boolean(),
  blocks: z.array(block),
  warnings: z.array(z.string()),
});
export type Work = z.infer<typeof work>;
type Block = Work["blocks"][number];
export const reviewEdit = z.strictObject({
  replaceAnswers: z.boolean().optional(),
  revision: z.int().positive(),
  answers,
  edits: z.array(
    z.strictObject({
      index: z.int().nonnegative(),
      current: text.optional(),
      decision: decision.optional(),
    }),
  ),
});
export type ReviewEdit = z.infer<typeof reviewEdit>;
export const startWork = (): Work => ({
  revision: 1,
  answers: {},
  asked: false,
  blocks: [],
  warnings: [],
});

export function interview(state: Work, previousObjective?: string) {
  if (state.materialsOnly) return { closed: true, pending: [] };
  const known = { objective: previousObjective, ...state.answers };
  const pending = interviewQuestions.filter(
    ({ key }) => known[key] === undefined,
  );
  return { closed: state.asked && pending.length <= 2, pending };
}
const row = /^Tramo\s+([A-Z])\s*(?:[|:;–-]\s*)?(\d+(?:,\d+)?)\s*m\.?$/i;
export function segment(line: string) {
  const match = row.exec(line);
  if (!match) return;
  const quantity = Number(match[2].replace(",", "."));
  if (!Number.isFinite(quantity) || quantity <= 0) return;
  return {
    description: "Tramo " + match[1].toUpperCase(),
    quantity,
    unit: "m",
  };
}
function originalKey(source: Block["source"]) {
  return JSON.stringify([
    source.attachmentId,
    source.page,
    source.line,
    source.quote,
  ]);
}
function linesOf(file: DocumentText, warnings: string[]) {
  return file.pages.flatMap((page, index) => {
    if (!page.trim())
      warnings.push(file.name + " · pág. " + (index + 1) + " ilegible");
    const separated = page.replace(
      /(?=\bTramo\s+[A-Z]\s*(?:[|:;–-]\s*)?\d+(?:,\d+)?\s*m\b)/gi,
      "\n",
    );
    return Array.from(separated.matchAll(/[^\r\n]{1,500}/gu), (m) =>
      m[0].trim(),
    ).flatMap((quote, line) =>
      quote
        ? [
            {
              attachmentId: file.id,
              name: file.name,
              page: index + 1,
              line,
              quote,
            },
          ]
        : [],
    );
  });
}
export function convert(
  state: Work,
  files: DocumentText[],
  warnings: string[],
) {
  const previous = new Map(state.blocks.map((b) => [originalKey(b.source), b]));
  const seen = new Set<string>();
  const blocks: Block[] = [];
  for (const file of files) {
    const key = JSON.stringify(file.pages);
    if (seen.has(key)) continue;
    seen.add(key);
    for (const source of linesOf(file, warnings)) {
      blocks.push(
        previous.get(originalKey(source)) ?? {
          source,
          current: source.quote,
          decisions: [],
        },
      );
    }
  }
  return { ...state, revision: state.revision + 1, blocks, warnings };
}
function historyLabel(quote: string, today: string) {
  if (/aluvión de 2025/i.test(quote)) return "Evento histórico";
  if (/visita/i.test(quote) && datesIn(quote).some((d) => d.value < today))
    return "Visita vencida";
}
export function reviewView(
  state: Work,
  today: string,
  data: TenderDocument = {},
) {
  const context = state.blocks.map((b) => b.source.quote).join("\n");
  const blocks = state.blocks.map((b) => ({
    ...b,
    segment: segment(b.source.quote) ? segment(b.current) : undefined,
    historical: historyLabel(b.source.quote, today),
    notes: observations(b.source.quote, context).map((note) => ({
      ...note,
      status: b.decisions.find((d) => d.id === note.id)?.status,
    })),
  }));
  const previousObjective = citedObjective(data)?.value;
  return {
    ...state,
    blocks,
    previousObjective,
    interview: interview(state, previousObjective),
  };
}
export type ReviewView = ReturnType<typeof reviewView>;
function decide(b: Block, d: z.infer<typeof decision>, context: string) {
  const note = observations(b.source.quote, context).find((n) => n.id === d.id);
  if (!note?.proposal || b.decisions.some((previous) => previous.id === d.id))
    return;
  if (d.status === "accepted" && b.current !== b.source.quote) return;
  const current = d.status === "accepted" ? note.proposal : b.current;
  return { ...b, current, decisions: [...b.decisions, d] };
}
function changeBlock(
  b: Block,
  edit: ReviewEdit["edits"][number],
  context: string,
) {
  if (edit.decision) return decide(b, edit.decision, context);
  if (!edit.current) return;
  const old = segment(b.source.quote);
  if (old && segment(edit.current)?.description !== old.description) return;
  return { ...b, current: edit.current };
}
export function correct(state: Work, edit: ReviewEdit, today: string) {
  if (edit.revision !== state.revision) return;
  if (edit.answers.visit && edit.answers.visit < today) return;
  const blocks = state.blocks.slice();
  const context = blocks.map((b) => b.source.quote).join("\n");
  for (const change of edit.edits) {
    const original = blocks[change.index];
    if (!original) return;
    const updated = changeBlock(original, change, context);
    if (!updated) return;
    blocks[change.index] = updated;
  }
  return {
    ...state,
    blocks,
    revision: state.revision + 1,
    answers: edit.replaceAnswers
      ? edit.answers
      : { ...state.answers, ...edit.answers },
  };
}
const removal = "Retiro extraordinario por el aluvión de 2025";
function exclusions(answer: Work["answers"]["removal"], explicit: string[]) {
  if (!answer && !explicit.length)
    return pendingFor(
      "requester",
      "Define si se incluye el retiro extraordinario.",
    );
  return [...new Set(answer === "Excluir" ? [...explicit, removal] : explicit)];
}
function scopeOf(a: Work["answers"], service: string | undefined) {
  if (!a.scope && !service)
    return pendingFor("requester", "Define los tramos.");
  return [service, a.scope, a.removal === "Incluir" ? removal : undefined]
    .filter(Boolean)
    .join(". ");
}
function rowsOf(blocks: Block[]) {
  const rows: NonNullable<TenderDocument["items"]> = [];
  const sources: NonNullable<TenderDocument["sources"]> = {};
  for (const b of blocks) {
    const original = segment(b.source.quote);
    const current = segment(b.current);
    if (!original || !current) continue;
    const { attachmentId, page, quote } = b.source;
    for (const field of ["description", "quantity", "unit"])
      sources["items." + rows.length + "." + field] = {
        attachmentId,
        page,
        quote,
      };
    rows.push({ id: "p" + (rows.length + 1), ...current });
  }
  return { rows, sources };
}
function serviceOf(need?: Need) {
  return need?.changes.find((change) => change.dimension === "scope")?.value;
}

function citedObjective(data: TenderDocument) {
  const source = data.sources?.["requirement.objective"];
  const value = text.safeParse(data.requirement?.objective);
  if (source && value.success) return { source, value: value.data };
}

function requirementOf(a: Work["answers"], data: TenderDocument, need?: Need) {
  const previous = a.objective ? undefined : citedObjective(data);
  const sources: NonNullable<TenderDocument["sources"]> = {};
  if (previous) sources["requirement.objective"] = previous.source;
  return { sources, requirement: requirementValues(a, previous?.value, need) };
}

function requirementValues(
  a: Work["answers"],
  previous: string | undefined,
  need?: Need,
) {
  return {
    objective:
      a.objective ?? previous ?? pendingFor("requester", "Define el objetivo."),
    scope: scopeOf(a, serviceOf(need)),
    exclusions: exclusions(a.removal, need?.exclusions ?? []),
  };
}

function retainedSources(data: TenderDocument, replaceItems: boolean) {
  const retained = Object.entries(data.sources ?? {}).filter(
    ([key]) =>
      !key.startsWith("requirement.") &&
      !(replaceItems && key.startsWith("items.")),
  );
  return Object.fromEntries(retained);
}

export function project(
  data: TenderDocument,
  state: Work,
  need?: Need,
): TenderDocument {
  if (state.materialsOnly) return data;
  const { rows, sources } = rowsOf(state.blocks);
  const retained = retainedSources(data, rows.length > 0);
  const selected = requirementOf(state.answers, data, need);
  const next = {
    ...data,
    requirement: selected.requirement,
    budget: {
      available:
        state.answers.budget ??
        pendingFor("finance", "Define el presupuesto disponible."),
    },
    sources: { ...retained, ...selected.sources, ...sources },
  };
  if (rows.length) next.items = rows;
  return next;
}
