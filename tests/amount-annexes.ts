import { demoTender } from "../src/tenders/demo";
import type { TenderDocument } from "../src/tenders/schema";

type Annex = NonNullable<TenderDocument["annexes"]>[number];

const withAmounts = (annex: Annex): Annex => {
  if (annex.id === "anexo-2")
    return {
      ...annex,
      fields: annex.fields.map((field) =>
        field.id === "obras" && field.type === "table"
          ? {
              ...field,
              columns: field.columns.flatMap((column) =>
                column.id === "obra"
                  ? [
                      column,
                      {
                        id: "monto",
                        label: "Monto",
                        type: "money" as const,
                        required: true,
                      },
                    ]
                  : [column],
              ),
            }
          : field,
      ),
    };

  if (annex.id === "anexo-3")
    return {
      ...annex,
      title: "Oferta económica",
      fields: [
        {
          id: "monto-total",
          label: "Monto total neto",
          type: "money",
          required: true,
          criterionId: "c-economic",
        },
        ...annex.fields,
      ],
    };

  return annex;
};

export const amountTender = {
  ...demoTender,
  annexes: demoTender.annexes.map(withAmounts),
};
