import { demoTender } from "../src/tenders/demo";
import type { TenderDocument } from "../src/tenders/schema";

export const requiredBond =
  "El adjudicado deberá entregar una garantía de fiel cumplimiento por el 5% del precio neto del contrato.";
export const waivedBond = "No se exigirá garantía de fiel cumplimiento.";

export function conflictingBases(
  waiver = waivedBond,
): NonNullable<TenderDocument["bases"]> {
  const [bond, fines] = demoTender.bases.administrative;
  return {
    ...demoTender.bases,
    administrative: [
      { ...bond, text: requiredBond },
      fines,
      {
        id: "a3",
        title: bond.title,
        text: waiver,
        origin: { kind: "requirement" },
      },
    ],
  };
}
