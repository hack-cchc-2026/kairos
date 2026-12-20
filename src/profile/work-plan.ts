import { z } from "zod";
import { progress } from "../workspace/progress";

export const planSnapshot = z.array(
  z.object({
    name: z.string(),
    status: z.enum(["done", "current", "pending", "review"]),
    reason: z.string().optional(),
  }),
);

export const planQuestion =
  /^¿?(?:c[oó]mo (?:vamos|va (?:la licitaci[oó]n|el plan|la preparaci[oó]n))|(?:ver |mostrar |mu[eé]strame (?:el )?)?(?:estado de la (?:gesti[oó]n|licitaci[oó]n)|plan de trabajo|avance de la licitaci[oó]n))[?.!]?$/iu;

type Plan = z.infer<typeof planSnapshot>;
const prefix = {
  done: "✓ ",
  current: "Paso actual · ",
  review: "Por revisar · ",
  pending: "Por hacer · ",
} satisfies Record<Plan[number]["status"], string>;

export function planSummary(plan: Plan, includePending: boolean) {
  const lines = ["Plan de trabajo · " + progress(plan) + " pasos completados."];
  for (const row of plan) {
    if (row.status === "pending" && !includePending) continue;
    const label = prefix[row.status] + row.name;
    lines.push(row.reason ? label + ". " + row.reason : label);
  }
  return lines.join("\n");
}
