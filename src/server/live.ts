import { z } from "zod";
import { Problem } from "./files";

export type Price = { inputUsdPerMTok: number; outputUsdPerMTok: number };
// What the turn may still spend under the deployment cap, checked before every model call.
export type Budget = { price: Price; remainingUsd: number };
export type Usage = { input: number; output: number };

const amount = z.coerce.number().positive().finite();
const env = z.object({
  OPENAI_MODEL: z.string().min(1),
  OPENAI_API_KEY: z.string().min(1),
  OPENAI_INPUT_USD_PER_MTOK: amount,
  OPENAI_OUTPUT_USD_PER_MTOK: amount,
  SPEND_CAP_USD: z.preprocess((value) => value || 100, amount),
});

export function liveConfig() {
  const parsed = env.safeParse(process.env);
  if (!parsed.success) throw new Problem(503, "Falta configurar el modelo.");
  const value = parsed.data;
  return {
    model: value.OPENAI_MODEL,
    capUsd: value.SPEND_CAP_USD,
    price: {
      inputUsdPerMTok: value.OPENAI_INPUT_USD_PER_MTOK,
      outputUsdPerMTok: value.OPENAI_OUTPUT_USD_PER_MTOK,
    },
  };
}
export function cost(usage: Usage, price: Price) {
  return (
    (usage.input * price.inputUsdPerMTok +
      usage.output * price.outputUsdPerMTok) /
    1e6
  );
}
export function spendLimit() {
  return new Problem(429, "Se alcanzó el tope de gasto del modelo.");
}
