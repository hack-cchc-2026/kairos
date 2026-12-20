import { z } from "zod";
import { money, type TenderDocument } from "./schema";
import type { Need } from "./history";

export const amountEdit = z.strictObject({ version: z.uuid(), amount: money });
export const amountConsent = amountEdit.extend({ confirmed: z.literal(true) });
export const publication = z.strictObject({ version: z.uuid() });
export type AmountEdit = z.infer<typeof amountEdit>;
export type AmountConsent = z.infer<typeof amountConsent>;

export const availableAmount = (data: TenderDocument) =>
  money.safeParse(data.budget?.available).data ?? null;

export function amountIssues(data: TenderDocument, confirmedAmount?: number) {
  const amount = availableAmount(data);
  if (amount === null || confirmedAmount === amount) return [];
  return [
    {
      path: "budget.available",
      message: "Confirma el monto de la nueva Licitación en la revisión final.",
    },
  ];
}

export function withBudget(need: Need, amount: number | undefined): Need {
  if (requested(need) === amount) return need;
  return {
    ...need,
    changes: [
      ...need.changes.filter((entry) => entry.dimension !== "budget"),
      { dimension: "budget", value: amount },
    ],
  };
}

const requested = (need: Need | null) =>
  need?.changes.find((entry) => entry.dimension === "budget")?.value;

export function interviewBudget(need: Need): Need | undefined {
  const state = need.work;
  if (!state) return need;
  const change = need.changes.find((entry) => entry.dimension === "budget");
  if (!change) return withBudget(need, state.answers.budget);
  if (change.value === state.answers.budget) return need;
  if (change.value === 0) return;
  return {
    ...need,
    work: {
      ...state,
      revision: state.revision + 1,
      answers: { ...state.answers, budget: change.value },
    },
  };
}

export function updatedBudget(
  data: TenderDocument,
  before: Need | null,
  next: Need,
): TenderDocument {
  const amount = requested(next);
  if (!data.budget || amount === requested(before)) return data;
  return {
    ...data,
    budget: {
      available: amount ?? {
        pending: {
          role: "finance",
          reason: "Finanzas debe indicar el Presupuesto disponible.",
        },
      },
    },
  };
}
