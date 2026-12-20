import type { ToolContext } from "../schemas";
import { readReviewMaterial, recordReview } from "./reviews";
import type { Material } from "../../offers/reviews";

type Advocate = "buyer-advocate" | "bidder-advocate";
type Act = (name: Advocate, step: string) => ToolContext;

function findings(snapshot: Material) {
  if (snapshot.part === "bidderReview") {
    const item = snapshot.tender.items[0];
    return item
      ? [
          {
            id: "margin",
            severity: "warning",
            description:
              "Verifica el margen de la primera Partida contra el costo de sus Insumos.",
            paths: ["offer.apu." + item.id, "offer.economic." + item.id],
          },
        ]
      : [];
  }
  return acceptanceFindings(snapshot);
}

function acceptanceFindings(snapshot: Material) {
  const annexes = snapshot.tender.annexes;
  const annex = annexes.findIndex((a) =>
    a.fields.some((f) => f.id === "acepta-bases" && f.required),
  );
  if (annex < 0) return [];
  const { id, fields } = annexes[annex];
  const field = fields.findIndex((f) => f.id === "acepta-bases");
  if (snapshot.offer.annexes?.[id]?.["acepta-bases"] !== false) return [];
  return [
    {
      id: "bases",
      severity: "admissibility",
      description: "El Anexo indica que no aceptas las bases.",
      paths: [
        `tender.annexes.${annex}.fields.${field}`,
        `offer.annexes.${id}.acepta-bases`,
      ],
    },
  ];
}

async function review(act: Act, name: Advocate) {
  const context = act(name, "readReviewMaterial");
  const snapshot = await readReviewMaterial.run({}, context);
  if ("refused" in snapshot) return snapshot.refused;
  act(name, "recordReview");
  const result = await recordReview.run(
    { findings: findings(snapshot) },
    context,
  );
  return "refused" in result ? result.refused : null;
}

export async function demoReviews(act: Act) {
  const results = await Promise.all([
    review(act, "buyer-advocate"),
    review(act, "bidder-advocate"),
  ]);
  return (
    results.find((message) => message !== null) ??
    "Guardé ambas revisiones adversariales. Lee los informes privados en «Oferta». Solo tú puedes enviarla."
  );
}
