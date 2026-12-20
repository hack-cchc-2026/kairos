import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { viewerOf } from "@/server/access";
import { receivedOffers, type ReceivedOffer } from "@/server/received-offers";
import { clp } from "@/offers/company";
import { criterionNote, shown } from "@/app/chat/offer-values";
import { Empty, EmptyTitle } from "@/components/ui/empty";
import { profiles } from "@/profile";
import { SectionHeader } from "../section-header";

const receivedOn = (instant: string | null) =>
  instant
    ? new Intl.DateTimeFormat("es-CL", {
        dateStyle: "medium",
        timeStyle: "short",
        hourCycle: "h23",
        timeZone: "America/Santiago",
      }).format(new Date(instant))
    : "";

type Annex = ReceivedOffer["annexes"][number];

function AnnexValues({ annex }: { annex: Annex }) {
  return (
    <section className="grid gap-1">
      <h4 className="font-medium">{annex.title}</h4>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        {annex.fields.map((field) => (
          <div key={field.id} className="contents">
            <dt className="text-muted-foreground">{field.label}</dt>
            <dd>
              {field.type === "table"
                ? field.rows
                    .map((cells) =>
                      cells
                        .map(
                          (cell, column) =>
                            cell.label +
                            ": " +
                            shown(cell.value, field.columns[column].type),
                        )
                        .join(" · "),
                    )
                    .join(" / ") || shown(field.value)
                : shown(field.value, field.type)}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Economic({ offer }: { offer: ReceivedOffer }) {
  return (
    <section className="grid gap-1">
      <h4 className="font-medium">Precios por Partida</h4>
      <table className="text-sm">
        <thead className="text-left text-muted-foreground">
          <tr>
            <th className="font-normal">Partida</th>
            <th className="font-normal">Cantidad</th>
            <th className="font-normal">Precio unitario</th>
            <th className="font-normal">Total</th>
          </tr>
        </thead>
        <tbody>
          {offer.economic.map((line) => (
            <tr key={line.id}>
              <td>{shown(line.description)}</td>
              <td>
                {shown(line.quantity)} {shown(line.unit)}
              </td>
              <td>{line.unitPrice === null ? "" : clp(line.unitPrice)}</td>
              <td>{line.total === null ? "" : clp(line.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="font-medium">
        Total: {offer.total === null ? "sin total" : clp(offer.total)}
      </p>
    </section>
  );
}

function Received({ offer }: { offer: ReceivedOffer }) {
  return (
    <article
      data-offer-id={offer.id}
      className="grid gap-4 rounded-lg border p-4"
    >
      <header className="grid gap-1">
        <h2 className="font-medium">{shown(offer.tenderName)}</h2>
        <p className="text-sm text-muted-foreground">
          Recibida el {receivedOn(offer.submittedAt)}
        </p>
      </header>
      {offer.annexes.map((annex) => (
        <AnnexValues key={annex.id} annex={annex} />
      ))}
      <section className="grid gap-2">
        <h4 className="font-medium">Oferta técnica</h4>
        {offer.technical.map((section) => (
          <div key={section.id} className="grid gap-0.5 text-sm">
            <span className="font-medium">{section.title}</span>
            <span className="text-muted-foreground">
              {criterionNote(section)}
            </span>
            <p>{shown(section.value)}</p>
          </div>
        ))}
      </section>
      <Economic offer={offer} />
    </article>
  );
}

// The Ofertas sent to the buyer's tenders. Evaluating them is out of scope.
export default async function ReceivedOffers() {
  const current = await auth.api.getSession({ headers: await headers() });
  if (!current) redirect("/login");
  const viewer = viewerOf(current.user);
  if (viewer.agent !== "kai") redirect("/chat");
  const offers = await receivedOffers(viewer.userId);
  return (
    <div className="shell">
      <SectionHeader agent={profiles.kai.name} />
      <main className="mx-auto flex max-w-3xl flex-col gap-4 p-4">
        <h1 className="font-semibold">Ofertas recibidas</h1>
        {offers.length === 0 ? (
          <Empty>
            <EmptyTitle>
              Todavía no llegan ofertas a tus licitaciones.
            </EmptyTitle>
          </Empty>
        ) : (
          offers.map((offer) => <Received key={offer.id} offer={offer} />)
        )}
      </main>
    </div>
  );
}
