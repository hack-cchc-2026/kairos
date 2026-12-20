import type { AmountReview } from "@/shared/contracts";
import { draftGuide, type GuideState } from "@/tenders/bases-guide";

const stateNames: Record<GuideState, string> = {
  covered: "Con cláusula",
  "not-applicable": "No aplica, justificado",
  pending: "Consulta abierta",
  "title-only": "Solo título, incompleta",
  gap: "Sin cláusula: adaptar o justificar",
};

// K12: the draft's administrative and technical clauses against the case
// guide, and the queries its omissions open with the demo's single contact.
export function BasesGuide({ review }: { review: AmountReview }) {
  if (!review.bases) return null;
  const { rows, queries } = draftGuide([
    ...review.bases.administrative,
    ...review.bases.technical,
  ]);
  return (
    <details className="rounded-lg border p-4">
      <summary className="min-h-11 cursor-pointer font-medium">
        Guía de las Bases · 12 materias
      </summary>
      <p className="my-2 text-sm">
        Guía del caso para revisar el borrador. Valida su vigencia,
        aplicabilidad y fuente con la persona responsable antes de tratar una
        materia como obligatoria. Ninguna fila bloquea la publicación.
      </p>
      <ol className="grid gap-1 text-sm" aria-label="Materias de la guía">
        {rows.map((row) => (
          <li key={row.numeral}>
            {row.numeral}. {row.subject} · {stateNames[row.state]}
            <small className="block">
              Licitación anterior · {row.previous.section} ·{" "}
              {row.previous.pages}
            </small>
          </li>
        ))}
      </ol>
      <h3 className="mt-4 font-medium">
        Consultas a la persona encargada de la licitación
      </h3>
      <p className="text-sm">
        Contacto simulado. No se envían mensajes reales. Cada punto queda
        abierto hasta que escribas su cláusula.
      </p>
      {queries.length ? (
        <ul className="my-2 text-sm" aria-label="Consultas abiertas">
          {queries.map((query) => (
            <li key={query.subject}>{query.subject}</li>
          ))}
        </ul>
      ) : (
        <p className="my-2 text-sm">Sin consultas abiertas.</p>
      )}
    </details>
  );
}
