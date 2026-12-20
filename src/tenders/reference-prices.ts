import { z } from "zod";
import type { DocumentText } from "../shared/contracts";
import {
  pricePlan,
  priorOffer,
  type priceStudy,
  type webReference,
} from "./schema";
import { procurement } from "./costing";

export type Study = z.infer<typeof priceStudy>;
export type Line = Study["lines"][number];
type Reference = Line["included"][number];
type Plan = z.infer<typeof pricePlan>;
type Request = Plan["supplies"][number];
type Author = { by: string; on: string };
export type Lookup = (
  family: string,
) => Promise<z.infer<typeof webReference>[]>;

export class PricingError extends Error {}

function readJson(page: string) {
  try {
    return z.json().parse(JSON.parse(page));
  } catch {
    return null;
  }
}

function pageQuotes(
  file: DocumentText,
  plan: Plan,
  page: string,
  index: number,
): Reference[] {
  const result = priorOffer.safeParse(readJson(page));
  if (!result.success || result.data.process !== plan.process) return [];
  const { bidder, date, quotes } = result.data;
  if (
    !plan.authorized.some(
      (entry) => entry.bidder === bidder && entry.file === file.name,
    )
  )
    return [];
  return quotes.map((q) => ({
    ...q,
    source: {
      kind: "offer",
      attachmentId: file.id,
      file: file.name,
      page: index + 1,
      bidder,
      date,
    },
  }));
}

function authorizedFiles(files: DocumentText[], plan: Plan) {
  const names = new Set(plan.authorized.map((entry) => entry.file));
  const selected = files.filter((file) => names.has(file.name));
  if (new Set(selected.map((file) => file.name)).size !== selected.length)
    throw new PricingError(
      "Hay más de un archivo con el mismo nombre autorizado. Revisa las ofertas.",
    );
  return selected;
}

export function pricingInputs(files: DocumentText[], process: string) {
  const plans = files.filter((file) => file.name === "apu.txt");
  const [file] = plans;
  if (plans.length !== 1 || file.pages.length !== 1)
    throw new PricingError(
      "Adjunta una sola pauta apu.txt para esta Recompra.",
    );
  const parsed = pricePlan.safeParse(readJson(file.pages[0]));
  if (!parsed.success || parsed.data.process !== process)
    throw new PricingError(
      "Revisa la pauta y el código de la Licitación anterior.",
    );
  const plan = parsed.data;
  const quotes = authorizedFiles(files, plan).flatMap((f) =>
    f.pages.flatMap((page, index) => pageQuotes(f, plan, page, index)),
  );
  return { plan, quotes, manifest: file.id };
}

function mismatch(request: Request, candidate: Reference | Request) {
  if (request.specification !== candidate.specification)
    return "especificación";
  if (request.unit !== candidate.unit) return "unidad";
  if (request.scope !== candidate.scope) return "alcance";
  if (request.conditions !== candidate.conditions) return "condiciones";
}

function compare(line: Line, quotes: Reference[]) {
  for (const quote of quotes) {
    if (line.family !== quote.family) continue;
    const reason = mismatch(line, quote);
    if (reason) line.excluded.push({ quote, reason });
    else line.included.push(quote);
  }
}

function average(included: Reference[]) {
  if (!included.length) return null;
  const sum = included.reduce((total, q) => total + BigInt(q.amount), 0n);
  const count = BigInt(included.length);
  return Number((2n * sum + count) / (2n * count));
}

async function propose(request: Request, quotes: Reference[], lookup: Lookup) {
  const line: Line = {
    ...request,
    included: [],
    excluded: [],
    mean: null,
    review: procurement("Confirma o corrige el precio de " + request.id + "."),
  };
  compare(line, quotes);
  if (!line.included.length) compare(line, await lookup(request.family));
  line.mean = average(line.included);
  if (line.mean === null)
    line.review = procurement(
      "Falta un precio con respaldo para " + request.id + ".",
    );
  return line;
}

function retained(request: Request, previous?: Study) {
  const line = previous?.lines.find(
    (l) => l.id === request.id && !("pending" in l.review),
  );
  if (!line) return;
  if (line.family !== request.family || mismatch(request, line))
    throw new PricingError("Cambió un Insumo revisado. Revisa la pauta.");
  return line;
}

function yieldDecision(previous: Study | undefined, id: string) {
  return previous?.lines.find((l) => l.id === id)?.yieldReview;
}
function withYieldReview(line: Line, previous?: Study) {
  if (!line.use) return line;
  const reviewed = yieldDecision(previous, line.id);
  if (reviewed) return { ...line, yieldReview: reviewed };
  if (line.use.rate) return line;
  return {
    ...line,
    yieldReview: procurement("Revisa el rendimiento de " + line.id + "."),
  };
}

export async function assessPrices(
  { plan, quotes, manifest }: ReturnType<typeof pricingInputs>,
  lookup: Lookup,
  previous?: Study,
): Promise<Study> {
  if (previous && previous.manifest !== manifest)
    throw new PricingError("La pauta cambió. Revisa el proceso.");
  const lines: Line[] = [];
  for (const request of plan.supplies) {
    const saved = retained(request, previous);
    const line = saved ?? (await propose(request, quotes, lookup));
    lines.push(withYieldReview(line, previous));
  }
  return {
    process: plan.process,
    lines,
    recipes: plan.recipes,
    budgetScope: plan.budgetScope,
    manifest,
  };
}

export function reviewPrice(
  study: Study,
  id: string,
  value: number,
  author: Author,
): Study {
  if (!study.lines.some((line) => line.id === id))
    throw new PricingError("Revisa el identificador del Insumo.");
  return {
    ...study,
    lines: study.lines.map((line) =>
      line.id === id ? { ...line, review: { ...author, value } } : line,
    ),
  };
}
