import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { AgentProfile } from "..";
import { defineLimits, defineSubagentLimits } from "../limits";
import { readReviewMaterial, recordReview } from "./reviews";
import { bobDemo } from "./demo";
import { offerPlanCommand } from "./work-plan";
import { machineryCommand } from "./machinery";
import {
  assessViability,
  fillAnnexes,
  findTenders,
  priceSupplies,
  readApu,
  readCompanyProfile,
  readOffer,
  readTender,
  recordDoubts,
  recordViability,
  searchPrice,
  writeApuStructure,
  writeTechnicalOffer,
} from "./tools";

const instructions = (name: string) =>
  readFileSync(join(process.cwd(), "src/profile/bob", name + ".md"), "utf8");

// One analyst per area of the Oferta (ADR 0033). Each assesses its area of the
// Viabilidad and prepares its parts of the Oferta.
export const bob: AgentProfile<"bob"> = {
  id: "bob",
  name: "Bob",
  instructions: instructions("instructions"),
  tools: [findTenders, readOffer],
  subagents: [
    {
      name: "legal-analyst",
      description:
        "Área legal de la Licitación de esta conversación: evalúa y registra la Viabilidad legal (Requisitos administrativos y vigencia de documentos al cierre), completa los Anexos desde la Ficha de empresa y anota las dudas. No toca precios ni la oferta técnica.",
      instructions: instructions("legal-analyst"),
      tools: [
        readTender,
        readCompanyProfile,
        assessViability,
        recordViability,
        fillAnnexes,
        recordDoubts,
      ],
      limits: defineSubagentLimits({ maxModelCalls: 8, maxToolCalls: 12 }),
    },
    {
      name: "financial-analyst",
      description:
        "Área financiera de la Licitación de esta conversación: evalúa y registra la Viabilidad económica (Presupuesto disponible contra el rango de la empresa) y pone precio a los Insumos que definió Técnica, con costos de la Ficha o precios publicados, más gastos generales y utilidad. No crea Insumos, no cambia rendimientos y no confirma precios.",
      instructions: instructions("financial-analyst"),
      tools: [
        readTender,
        readCompanyProfile,
        assessViability,
        recordViability,
        readApu,
        searchPrice,
        priceSupplies,
      ],
      limits: defineSubagentLimits({ maxModelCalls: 14, maxToolCalls: 18 }),
    },
    {
      name: "technical-analyst",
      description:
        "Área técnica de la Licitación de esta conversación: evalúa y registra la Viabilidad técnica (cobertura, experiencia y maquinaria), redacta la oferta técnica por sección y define la estructura del APU de cada Partida (Insumos, unidades y rendimientos). No pone precios.",
      instructions: instructions("technical-analyst"),
      tools: [
        readTender,
        readCompanyProfile,
        assessViability,
        recordViability,
        writeTechnicalOffer,
        readApu,
        writeApuStructure,
      ],
      limits: defineSubagentLimits({ maxModelCalls: 10, maxToolCalls: 14 }),
    },
    ...(["buyer-advocate", "bidder-advocate"] as const).map((name) => ({
      name,
      description:
        name === "buyer-advocate"
          ? "Revisa admisibilidad y evaluación como comité."
          : "Revisa costos y compromisos de la empresa.",
      instructions: instructions(name),
      fixedTask:
        "Revisa la Oferta de esta conversación y guarda tu informe independiente.",
      tools: [readReviewMaterial, recordReview],
      limits: defineSubagentLimits({ maxModelCalls: 5, maxToolCalls: 6 }),
    })),
  ],
  limits: defineLimits({
    maxFileMiB: 20,
    maxPdfPages: 200,
    maxFileChars: 1000000,
    maxModelCalls: 12,
    maxToolCalls: 24,
    timeoutMs: 240000,
  }),
  // The person's explicit orders, run before the model in every mode.
  command: async (input, signal, emit) =>
    (await offerPlanCommand(input, signal, emit)) ??
    machineryCommand(input, signal, emit),
  demo: bobDemo,
};
