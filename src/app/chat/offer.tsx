import { useEffect, useState } from "react";
import type { OfferView } from "@/server/offer-thread";
import type { ViabilityCheck } from "@/offers/schema";
import { clp } from "@/offers/company";
import { instant } from "@/tenders/schema";
import { closingLabel } from "./home-view";
import { Empty, EmptyTitle } from "@/components/ui/empty";
import { blockersOf } from "@/offers/view";
import { areas, viabilityParts } from "@/offers/viability";
import {
  AnnexesForm,
  EconomicForm,
  SendOffer,
  TechnicalForm,
} from "./offer-forms";
import { OfferReviews } from "./offer-reviews";
import { shown } from "./offer-values";
import { sectionId } from "./shell";

const recommendationLabels = {
  participate: "Participar",
  "participate-with-pending": "Participar con pendientes",
  decline: "No participar",
} as const;
const verdictLabels = {
  viable: "Viable",
  "viable-with-pending": "Viable con pendientes",
  "not-viable": "No viable",
} as const;
const statusLabels = {
  met: "Cumple",
  pending: "Pendiente",
  unmet: "No cumple",
} as const;
const areaLabels = {
  economic: "Económica",
  technical: "Técnica",
  legal: "Legal",
} as const;
// What each cited path names, for the person. Unknown paths show as they are.
const pathLabels: Record<string, string> = {
  "budget.available": "Presupuesto disponible",
  "general.buyer.region": "Región del comprador",
  "schedule.closing": "Cierre de ofertas",
  requisites: "Requisito",
  amountRange: "Rango de monto",
  regions: "Regiones",
  experience: "Experiencia",
  machinery: "Maquinaria",
  legalDocuments: "Documento legal",
  identity: "Identificación",
};
const label = (path: string) =>
  pathLabels[path] ?? pathLabels[path.split(".")[0]] ?? path;

function tenderQuote({ path, quote }: ViabilityCheck["tender"]) {
  if (path !== "schedule.closing" || !instant.safeParse(quote).success)
    return quote;
  return closingLabel(quote);
}

function Check({ check }: { check: ViabilityCheck }) {
  return (
    <li className="grid gap-1 border-l-2 pl-3 text-sm">
      <span className="font-medium">{statusLabels[check.status]}</span>
      <span>
        <span className="text-muted-foreground">
          {label(check.tender.path)}:{" "}
        </span>
        {tenderQuote(check.tender)}
      </span>
      <span>
        <span className="text-muted-foreground">Ficha de empresa: </span>
        {check.company
          ? label(check.company.path) + " · " + check.company.quote
          : "Sin dato"}
      </span>
    </li>
  );
}

const blockLabels = {
  missing: "Falta",
  pending: "Pendiente",
  invalid: "Revisa",
} as const;
const stageLabels = { offer: "para ofertar", contract: "para contratar" };
const categoryLabels = {
  administrative: "Administrativo",
  technical: "Técnico",
  economic: "Económico",
};

function Blockers({ offer, waiting }: { offer: OfferView; waiting: boolean }) {
  const blockers = blockersOf(offer.tender, offer.data, offer.issues);

  // SendOffer says when it was sent.
  if (offer.status === "submitted") return null;

  if (waiting && blockers.length === 0)
    return (
      <p className="text-sm" role="status">
        Reconoce cada Hallazgo de admisibilidad para enviar.
      </p>
    );
  if (blockers.length === 0)
    return <p className="text-sm">No queda nada que impida enviarla.</p>;

  return (
    <ul className="grid gap-1 text-sm">
      {blockers.map(({ place, kind, reason }) => (
        <li key={place} className="border-l-2 pl-3">
          <span className="font-medium">{blockLabels[kind]}</span>
          {": " + place}
          {reason && <span className="text-muted-foreground"> · {reason}</span>}
        </li>
      ))}
    </ul>
  );
}

// Each area as its analyst recorded it. The recommendation is the server's,
// and only exists once the three areas are in.
function Viability({ offer }: { offer: OfferView }) {
  const written = areas.flatMap((area) => {
    const part = offer.data[viabilityParts[area]];

    return part ? [{ area, part }] : [];
  });

  if (written.length === 0)
    return (
      <Empty>
        <EmptyTitle>
          Pídele a Bob que evalúe si te conviene participar.
        </EmptyTitle>
      </Empty>
    );

  const missing = areas.filter(
    (area) => !written.some((entry) => entry.area === area),
  );

  return (
    <>
      <p>
        {offer.recommendation ? (
          <>
            Recomendación:{" "}
            <strong>{recommendationLabels[offer.recommendation]}</strong>
          </>
        ) : (
          "Sin recomendación: falta evaluar " +
          missing.map((area) => areaLabels[area]).join(", ") +
          "."
        )}
      </p>
      {written.map(({ area, part }) => (
        <article key={area} className="grid gap-2 rounded-lg border p-3">
          <h4 className="font-medium">
            {areaLabels[area]} · {verdictLabels[part.verdict]}
          </h4>
          <p className="text-sm">{part.reason}</p>
          <ul className="grid gap-2">
            {part.citations.map((check, index) => (
              <Check key={index} check={check} />
            ))}
          </ul>
        </article>
      ))}
    </>
  );
}

type DeliveryProps = {
  offer: OfferView;
  conversationId: string;
  saved: (offer: OfferView) => void;
  busy: boolean;
  requestReview: () => void;
};
function Delivery({
  offer,
  conversationId,
  saved,
  busy,
  requestReview,
}: DeliveryProps) {
  const [ids, select] = useState<string[]>([]);
  const accepted = new Set(ids.map((id) => "buyerReview." + id));
  const pending = {
    ...offer,
    issues: offer.issues.filter((i) => !accepted.has(i.path)),
  };
  const blockers = {
    ...pending,
    issues: pending.issues.filter((i) => !i.path.startsWith("buyerReview.")),
  };
  return (
    <section className="grid min-w-0 gap-3">
      <h3 className="font-medium">Para enviar</h3>
      <OfferReviews
        offer={offer}
        selection={{ ids, select }}
        requestReview={requestReview}
        busy={busy}
      />
      <Blockers
        offer={blockers}
        waiting={pending.issues.length > blockers.issues.length}
      />
      <SendOffer
        offer={pending}
        conversationId={conversationId}
        saved={saved}
        unsaved={busy}
        acknowledgedIds={ids}
      />
    </section>
  );
}

export function OfferPanel({
  offer,
  conversationId,
  saved,
  lock,
  busy,
  requestReview,
}: DeliveryProps & {
  lock: (value: boolean) => void;
}) {
  // The parts with unsaved text; the workspace stays here while any has some.
  const [unsaved, setUnsaved] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => lock(unsaved.size > 0), [unsaved, lock]);
  const dirty = (part: string) => (value: boolean) =>
    setUnsaved((prev) => {
      if (prev.has(part) === value) return prev;
      const next = new Set(prev);
      if (value) next.add(part);
      else next.delete(part);
      return next;
    });
  const { tender, data } = offer;
  const available = tender.budget.available;
  return (
    <div className="grid h-full content-start gap-4 overflow-y-auto pr-1">
      <section className="grid gap-1">
        <h2 className="font-medium">{shown(tender.general.name)}</h2>
        <p className="text-sm text-muted-foreground">
          {tender.general.buyer.name} · {tender.general.buyer.region} ·
          Presupuesto disponible{" "}
          {typeof available === "number" ? clp(available) : "pendiente"}
        </p>
      </section>
      <section id={sectionId("offer", "viability")} className="grid gap-3">
        <h3 className="font-medium">Viabilidad</h3>
        <Viability offer={offer} />
      </section>
      <Delivery
        key={offer.id + "-" + offer.revision}
        offer={offer}
        conversationId={conversationId}
        saved={saved}
        busy={busy || unsaved.size > 0}
        requestReview={requestReview}
      />
      <section className="grid gap-2">
        <h3 className="font-medium">Requisitos</h3>
        <ul className="grid gap-2 text-sm">
          {tender.requisites.map((requisite) => (
            <li key={requisite.id} className="grid gap-0.5 border-l-2 pl-3">
              <span className="text-muted-foreground">
                {categoryLabels[requisite.category]},{" "}
                {stageLabels[requisite.stage]}
              </span>
              <q>{requisite.description}</q>
            </li>
          ))}
        </ul>
      </section>
      <section id={sectionId("offer", "annexes")} className="grid gap-2">
        <h3 className="font-medium">Anexos</h3>
        <AnnexesForm
          key={JSON.stringify(data.annexes)}
          offer={offer}
          conversationId={conversationId}
          saved={saved}
          dirty={dirty("annexes")}
        />
      </section>
      <section id={sectionId("offer", "technical")} className="grid gap-2">
        <h3 className="font-medium">Oferta técnica</h3>
        <TechnicalForm
          key={JSON.stringify(data.technical)}
          offer={offer}
          conversationId={conversationId}
          saved={saved}
          dirty={dirty("technical")}
        />
      </section>
      <section id={sectionId("offer", "economic")} className="grid gap-2">
        <h3 className="font-medium">Oferta económica</h3>
        <EconomicForm
          key={JSON.stringify([data.apu, data.economic])}
          offer={offer}
          conversationId={conversationId}
          saved={saved}
          dirty={dirty("economic")}
        />
      </section>
      <section className="grid gap-2">
        <h3 className="font-medium">Dudas</h3>
        {data.doubts?.length ? (
          <ul className="grid gap-1 text-sm">
            {data.doubts.map((doubt) => (
              <li key={doubt} className="border-l-2 pl-3">
                {doubt}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Sin dudas anotadas.</p>
        )}
      </section>
    </div>
  );
}
