import type { OfferView } from "@/server/offer-thread";
import type { Review } from "@/offers/schema";
import { currentReview, preparation } from "@/offers/stages";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";

type Selection = { ids: string[]; select: (ids: string[]) => void };
type Finding = Review["findings"][number];
function FindingView({
  finding,
  action,
}: {
  finding: Finding;
  action: Selection | null;
}) {
  const { id, description, severity, evidence } = finding;
  return (
    <li className="grid min-w-0 gap-2 border-l-2 pl-3 text-sm [overflow-wrap:anywhere]">
      <p>
        <strong>
          {severity === "warning" ? "Advertencia" : "Admisibilidad"}
        </strong>{" "}
        · {description}
      </p>
      {evidence.map(({ path, quote }, index) => (
        <div key={index} className="text-muted-foreground">
          <p>{path}</p>
          <q>{quote}</q>
        </div>
      ))}
      {action && severity === "admissibility" && (
        <Field orientation="horizontal">
          <FieldLabel className="min-h-11 cursor-pointer">
            <input
              type="checkbox"
              checked={action.ids.includes(id)}
              onChange={(event) =>
                action.select(
                  event.target.checked
                    ? [...action.ids, id]
                    : action.ids.filter((value) => value !== id),
                )
              }
            />
            Reconozco este Hallazgo de admisibilidad ({id})
          </FieldLabel>
        </Field>
      )}
    </li>
  );
}
const reports = [
  ["buyerReview", "Comité evaluador"],
  ["bidderReview", "Empresa"],
] as const;

function reviewGuide(offer: OfferView, ready: boolean) {
  if (!ready)
    return "Completa las tres áreas y confirma los precios para pedir las revisiones.";
  const current = reports.every(([part]) =>
    currentReview(offer.data, offer.issues, part),
  );
  return current
    ? "Las dos revisiones están vigentes para la Oferta guardada."
    : "Ya puedes pedir ambas revisiones.";
}

export function OfferReviews({
  offer,
  selection,
  requestReview,
  busy,
}: {
  offer: OfferView;
  selection: Selection;
  requestReview: () => void;
  busy: boolean;
}) {
  const stages = preparation(offer.data, offer.issues);
  const ready = stages.every((stage) => stage.ready);
  const draft = offer.status === "draft";
  return (
    <>
      {draft && (
        <div className="grid gap-2 text-sm">
          <p>{stages.map((s) => s.name + " · " + s.state).join(" / ")}</p>
          <p className="text-muted-foreground">
            {!busy && reviewGuide(offer, ready)} Los informes son privados. Si
            editas la Oferta, pide ambas revisiones de nuevo.
          </p>
          <Button
            className="min-h-11 justify-self-start"
            variant="outline"
            disabled={busy || !ready}
            onClick={requestReview}
          >
            Pedir ambas revisiones
          </Button>
        </div>
      )}
      {reports.map(([part, title]) => {
        const report = offer.data[part];
        if (!report) return null;
        const stale = !currentReview(offer.data, offer.issues, part);
        return (
          <section
            key={part}
            className="grid min-w-0 gap-2 rounded-lg border p-3"
          >
            <h4 className="font-medium">
              {title} · {stale ? "Vencida" : "Vigente"} · Lectura{" "}
              {report.revision}
            </h4>
            {report.findings.length === 0 ? (
              <p className="text-sm">Sin hallazgos.</p>
            ) : (
              <ul className="grid min-w-0 gap-3">
                {report.findings.map((finding) => (
                  <FindingView
                    key={finding.id}
                    finding={finding}
                    action={draft && !stale ? selection : null}
                  />
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </>
  );
}
