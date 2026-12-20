import type { Finding } from "./passages";
import { reviewTender } from "./review";
import type { buyerRoles, TenderDocument } from "./schema";

type BuyerRole = (typeof buyerRoles)[number];

export type UrgentAction = {
  // Stable across reviews: the rule and the element it reads.
  key: string;
  role: BuyerRole;
  reason: string;
  action: string;
};

type AmountState = { amount: number | null; confirmed: boolean };

// Derived from the current draft on every read: opening a notice resolves
// nothing, and only fixing the draft or a human confirmation removes one.
export function urgentActions(
  data: TenderDocument,
  { amount, confirmed }: AmountState,
  now: Date,
): UrgentAction[] {
  const blocking = reviewTender(data, now).flatMap((finding) =>
    finding.severity === "blocking"
      ? [
          {
            key: findingKey(finding),
            role: finding.role ?? "procurement",
            reason: finding.description,
            action: "Corregir el borrador",
          },
        ]
      : [],
  );
  const amountAction =
    amount === null || confirmed
      ? []
      : [
          {
            key: "amount:" + amount,
            role: "procurement" as const,
            reason:
              "El Presupuesto disponible de $" +
              amount.toLocaleString("es-CL") +
              " espera tu confirmación.",
            action: "Confirmar el monto",
          },
        ];
  return [
    ...new Map(blocking.map((entry) => [entry.key, entry])).values(),
    ...amountAction,
  ];
}

export function findingKey({ id, citations, description }: Finding) {
  const rule = id.replace(/-\d+$/u, "");
  if (rule === "criteria-total") return "criteria-total:criteria.items";
  if (rule === "minimum-content") return rule + ":" + description;
  return rule + ":" + citations.map(({ path }) => path).join("|");
}
