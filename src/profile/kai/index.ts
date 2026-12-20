import { basesWriter, draftingDemo } from "./prepare-bases";
import { advanceToReview, reviewRequest } from "./review-request";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { AgentProfile, DemoTurn } from "..";
import { defineLimits } from "../limits";
import {
  budgetEstimator,
  planCommand,
  priceDemo,
  reviewCommand,
} from "./estimate";
import { recoverTender } from "./recover";
import { repurchaseDemo } from "./repurchase-demo";
import { technicalDemo } from "./technical";
import { kaiDemo } from "./demo";
import { historyAnalyst } from "./history-analyst";
import { workPlanCommand } from "./work-plan";
import { readTender, registerNeed } from "./tender";

const commands: DemoTurn[] = [
  recoverTender,
  workPlanCommand,
  advanceToReview,
  planCommand,
  reviewRequest,
  reviewCommand,
];

export const kai: AgentProfile<"kai"> = {
  id: "kai",
  name: "KAI",
  instructions: readFileSync(
    join(process.cwd(), "src/profile/kai/instructions.md"),
    "utf8",
  ),
  tools: [registerNeed, readTender],
  subagents: [historyAnalyst, budgetEstimator, basesWriter],
  limits: defineLimits({
    maxFileMiB: 20,
    maxPdfPages: 200,
    maxFileChars: 1000000,
    maxModelCalls: 12,
    maxToolCalls: 24,
    timeoutMs: 240000,
  }),
  // The person's explicit orders, run before the model in every mode.
  command: async (input, signal, emit) => {
    for (const command of commands) {
      const result = await command(input, signal, emit);
      if (result) return result;
    }
  },
  demo: async (input, signal, emit) => {
    const technical = await technicalDemo(input, signal, emit);
    if (technical) return technical;
    if (/\bpublica(?:r|la|lo)?\b/iu.test(input.text))
      return {
        text: "Abre la revisión final en la Ficha. Confirma el monto de la nueva Licitación si sigue pendiente y revisa los demás requisitos antes de publicar. El chat no confirma el monto ni publica.",
        refs: [],
      };
    return (
      (await priceDemo(input, signal, emit)) ??
      (await draftingDemo(input, signal, emit)) ??
      (await repurchaseDemo(input, signal, emit)) ??
      kaiDemo(input, signal, emit)
    );
  },
};
