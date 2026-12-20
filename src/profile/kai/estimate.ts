import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { SubagentSpec, DemoTurn } from "..";
import { defineSubagentLimits } from "../limits";
import { defineTool } from "../schemas";
import { catalogLookup } from "../../server/price-catalog";
import {
  readConversationTender,
  savePreparation,
} from "../../server/tender-store";
import { estimate } from "../../tenders/estimate";
import { planProcess, planRequest } from "../../tenders/plan-process";
import { shownChileDay } from "../../tenders/passages";
import { isPending } from "../../tenders/costing";
import {
  PricingError,
  type Line,
  type Lookup,
} from "../../tenders/reference-prices";
import { prepareBases } from "./prepare-bases";
import { budgetSummary } from "./budget-summary";
import { apuReport, type Estimate } from "./apu-report";
import { money, type TenderWrite } from "../../tenders/schema";
import { refused } from "./tender";

const repository = { load: readConversationTender, save: savePreparation };
const clp = (amount: number) => "$" + amount.toLocaleString("es-CL");

function citation({ source, amount }: Line["included"][number]) {
  const origin =
    source.kind === "web"
      ? source.url
      : source.bidder + " · " + source.file + " · p. " + source.page;
  return clp(amount) + " · " + origin + " · " + source.date;
}

function describe(line: Line) {
  const equation =
    line.mean === null
      ? "Sin precio con respaldo"
      : line.included.map((q) => clp(q.amount)).join(" + ") +
        ") ÷ " +
        line.included.length +
        " = " +
        clp(line.mean);
  const decision =
    "pending" in line.review
      ? line.review.pending.reason
      : "Revisado el " + line.review.on + " por ti · " + clp(line.review.value);
  return [
    line.id + " · " + line.specification + " / " + line.unit,
    line.mean === null ? equation : "(" + equation,
    ...line.included.map(citation),
    ...line.excluded.map(
      ({ quote, reason }) =>
        "Se excluye " +
        citation(quote) +
        " por " +
        reason +
        " diferente (" +
        quote.specification +
        ", " +
        quote.unit +
        ", " +
        quote.scope +
        ", " +
        quote.conditions +
        ").",
    ),
    decision,
  ];
}

function summary(result: Estimate) {
  return [
    ...result.costing.study.lines.flatMap(describe),
    ...apuReport(result),
    ...budgetSummary(result.report),
    "Confirma o corrige cada propuesta al final con «APU precio identificador pesos», en pesos enteros sin puntos. La confirmación del Presupuesto disponible es independiente.",
  ].join("\n");
}

async function reply(operation: () => Promise<Estimate>) {
  try {
    return summary(await operation());
  } catch (error) {
    if (error instanceof PricingError) return error.message;
    return refused(error).rejected;
  }
}

const estimatePrices = defineTool({
  name: "estimatePrices",
  description:
    "Compare authorized offers against apu.txt for this draft. Return the private calculation and sources. Cannot confirm prices.",
  input: z.strictObject({}),
  output: z.string(),
  execute: (_, context) => {
    if (
      context.caller.agent !== "kai" ||
      context.caller.subagent !== "budget-estimator"
    )
      throw new Error("Acceso denegado.");
    return reply(() =>
      estimate(
        repository,
        context.conversation,
        {
          kind: "estimate",
          files: context.files,
          lookup: catalogLookup(context.signal),
        },
        context.signal,
      ),
    );
  },
});

export const budgetEstimator: SubagentSpec<"budget-estimator"> = {
  name: "budget-estimator",
  description:
    "Compare supply prices for the registered Recompra from the buyer's apu.txt and prior offers.",
  instructions: readFileSync(
    join(process.cwd(), "src/profile/kai/budget-estimator.md"),
    "utf8",
  ),
  tools: [estimatePrices],
  limits: defineSubagentLimits(),
};

const simulated: Lookup = async (family) =>
  family === "cerco"
    ? [30000, 34000].map((amount) => ({
        family,
        specification: "malla",
        unit: "m",
        scope: "instalado",
        conditions: "neto",
        amount,
        source: {
          kind: "web",
          url: "https://example.invalid/" + amount,
          date: "2026-05-10",
        },
      }))
    : [];

export const priceDemo: DemoTurn = async (input, signal, emit) => {
  const drafting =
    /^prepara las bases\b/iu.test(input.text.trim()) &&
    input.files.some((file) => file.name === "apu.txt");
  if (!drafting && !/^revisa los precios\b/iu.test(input.text.trim())) return;
  emit({ type: "activity", label: "budget-estimator · estimatePrices" });
  const chat = { id: input.conversationId, ownerId: input.ownerId };
  const text = await reply(() =>
    estimate(
      repository,
      chat,
      { kind: "estimate", files: input.files, lookup: simulated },
      signal,
    ),
  );
  const sections = drafting ? await prepareBases(chat, signal) : "";
  return {
    text: "Consulta web simulada.\n" + text + "\n" + sections,
    refs: [],
  };
};

export const reviewCommand: DemoTurn = async (input, signal) => {
  const match =
    /^APU (precio|rendimiento) ([a-z0-9-]+) ([0-9]+(?:,[0-9]+)?)$/iu.exec(
      input.text.trim(),
    );
  if (!match) return;
  const kind = match[1].toLowerCase() === "precio" ? "price" : "yield";
  const schema = kind === "price" ? money.positive() : z.number().positive();
  const value = schema.safeParse(Number(match[3].replace(",", ".")));
  if (!value.success)
    return {
      text: "Revisa el valor. Usa pesos enteros para el precio y un rendimiento positivo.",
      refs: [],
    };
  const chat = { id: input.conversationId, ownerId: input.ownerId };
  const on = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Santiago",
  }).format(new Date());
  const text = await reply(() =>
    estimate(
      repository,
      chat,
      { kind, id: match[2], value: value.data, on },
      signal,
    ),
  );
  return { text, refs: [] };
};

const planRepository = {
  load: readConversationTender,
  save: (
    chat: Parameters<typeof savePreparation>[0],
    basis: Parameters<typeof savePreparation>[1],
    writes: TenderWrite[],
    signal: AbortSignal,
  ) => savePreparation(chat, basis, { part: "plan", writes }, signal),
};

const pendingText = (value: string | { pending: { reason: string } }) =>
  typeof value === "string" ? shownChileDay(value) : value.pending.reason;

type Planned = Awaited<ReturnType<typeof planProcess>>;

function tierText(procedure: Planned["procedure"], referenceBudget: number) {
  if (isPending(procedure.utm))
    return "Tramo pendiente: " + procedure.utm.pending.reason;
  if (procedure.utmValue === undefined) return "Tramo pendiente: falta la UTM.";
  return (
    "Tramo " +
    procedure.type +
    ": " +
    clp(referenceBudget) +
    " equivalen a " +
    procedure.utm.toLocaleString("es-CL", { maximumFractionDigits: 2 }) +
    " UTM con la UTM de CLP " +
    procedure.utmValue.toLocaleString("es-CL") +
    " (" +
    procedure.article +
    ")."
  );
}

function analysisText(duty: Planned["procedure"]["mandatoryAnalysis"]) {
  if (duty === true) return "El análisis técnico y económico es obligatorio.";
  if (duty === false || duty === undefined)
    return "El análisis técnico y económico no es obligatorio.";
  return "Pendiente · Legal: " + duty.pending.reason;
}

// «Calcula el tramo y el cronograma para publicar el 21-12-2026.» The person's
// order runs the same rules in demo and live mode (ADR 0056).
export const planCommand: DemoTurn = async (input, signal, emit) => {
  const request = planRequest(input.text);
  if (!request) return;
  if (!request.publication)
    return {
      text: "Indica el día previsto de publicación, por ejemplo «Calcula el tramo y el cronograma para publicar el 21-12-2026». Agrega «sin gran complejidad» o «de gran complejidad» si ya lo sabes, y «adjudicar el 15-03-2027» para fijar la adjudicación.",
      refs: [],
    };
  emit({ type: "activity", label: "budget-estimator · planProcess" });
  const chat = { id: input.conversationId, ownerId: input.ownerId };
  try {
    const { procedure, schedule, warnings, referenceBudget } =
      await planProcess(
        planRepository,
        chat,
        {
          publication: request.publication,
          greatComplexity: request.greatComplexity,
          award: request.award,
        },
        signal,
      );
    return {
      text: [
        tierText(procedure, referenceBudget),
        analysisText(procedure.mandatoryAnalysis),
        ...warnings,
        "Cronograma en hora de Chile, en días hábiles sin feriados:",
        "Publicación: " + pendingText(schedule.publication),
        "Fin de preguntas: " + pendingText(schedule.questionsEnd),
        "Respuestas: " + pendingText(schedule.answersPublication),
        "Cierre: " + pendingText(schedule.closing),
        "Apertura: " + pendingText(schedule.opening),
        "Adjudicación: " + pendingText(schedule.award),
        "Si cambian las cantidades o los precios, pídeme recalcular el tramo y el cronograma.",
      ].join("\n"),
      refs: [],
    };
  } catch (error) {
    if (error instanceof PricingError) return { text: error.message, refs: [] };
    return { text: refused(error).rejected, refs: [] };
  }
};
