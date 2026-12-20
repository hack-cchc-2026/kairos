import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { session, authorize } from "@/server/access";
import { readFicha } from "@/server/tender-store";
import { Button } from "@/components/ui/button";
import { FichaView } from "../ficha";
import { numberedAnnexes } from "@/tenders/passages";
import { isPending } from "@/tenders/costing";
import type { AmountReview } from "@/shared/contracts";
import { pendingFields } from "./blocker-labels";
import { FinalAmount } from "./final-amount";
import { PendingClauses } from "./pending-clauses";
import { RubricForm } from "./rubric-form";
import { TieBreakForm } from "./tie-break-form";
import { RubricCalibration } from "./rubric-calibration";
import { Proposals } from "./proposals";
import { BasesGuide } from "./bases-guide";
import { profiles } from "@/profile";
import { AppHeader } from "../../app-header";

async function ownedFicha(id: string) {
  const viewer = await session(await headers()).catch(() => null);
  if (viewer?.agent !== "kai") notFound();
  await authorize(viewer.userId, id).catch(() => notFound());
  return readFicha(id);
}

function BasesDownload({
  hasGeneral,
  review,
}: {
  hasGeneral: boolean;
  review: AmountReview;
}) {
  if (!hasGeneral || !review.bases || !review.annexes) return null;
  return (
    <Button asChild variant="outline" className="min-h-11 justify-self-start">
      <a
        href={`/api/conversations/${encodeURIComponent(review.conversationId)}/bases.docx`}
        download
      >
        Descargar bases y anexos en Word
      </a>
    </Button>
  );
}

function Documents({ review }: { review: AmountReview }) {
  const { bases, annexes } = review;
  return (
    <details className="rounded-lg border p-4">
      <summary className="min-h-11 cursor-pointer font-medium">
        Bases y Anexos
      </summary>
      {bases &&
        [...bases.technical, ...bases.administrative].map((clause) => (
          <section key={clause.id} className="my-4">
            <h3 className="font-medium">{clause.title}</h3>
            <p className="whitespace-pre-wrap">
              {isPending(clause.text)
                ? clause.text.pending.reason
                : clause.text}
            </p>
          </section>
        ))}
      {numberedAnnexes(annexes ?? []).map(({ number, annex }) => (
        <section key={annex.id} className="my-4">
          <h3 className="font-medium">
            Anexo {number} · {annex.title}
          </h3>
          <ul>
            {annex.fields.map((field) => (
              <li key={field.id}>
                {field.label}
                {field.type === "table" &&
                  " · " +
                    field.columns.map((column) => column.label).join(", ")}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </details>
  );
}

export default async function Review({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}) {
  const { id } = await searchParams;
  if (!id) notFound();
  const ficha = await ownedFicha(id);
  if (!ficha?.amountReview) notFound();
  const review = ficha.amountReview;
  return (
    <div className="shell">
      <AppHeader start={<b>{profiles.kai.name}</b>} />
      <main className="mx-auto grid max-w-3xl gap-5 p-4 wrap-anywhere">
        <Button
          asChild
          variant="outline"
          className="min-h-11 justify-self-start"
        >
          <a href={"/chat?id=" + id}>Volver a la conversación</a>
        </Button>
        <h1 className="text-xl font-semibold">
          Revisión final de la Licitación
        </h1>
        <details className="rounded-lg border p-4">
          <summary className="min-h-11 cursor-pointer font-medium">
            Ficha y Partidas
          </summary>
          <FichaView ficha={ficha} hideReviewLink phase="final-review" />
        </details>
        <Documents review={review} />
        <BasesDownload
          hasGeneral={Boolean(ficha.data.general)}
          review={review}
        />
        {ficha.status === "draft" && <Proposals review={review} />}
        {ficha.status === "draft" && <PendingClauses review={review} />}
        {ficha.status === "draft" && (
          <RubricForm key={"rubric-" + review.revision} review={review} />
        )}
        {ficha.status === "draft" && (
          <TieBreakForm key={"tie-break-" + review.revision} review={review} />
        )}
        {ficha.status === "draft" && <BasesGuide review={review} />}
        {ficha.status === "draft" && <RubricCalibration />}
        {ficha.status === "published" ? (
          <p role="status">Licitación publicada en la plataforma.</p>
        ) : (
          <FinalAmount
            fields={pendingFields(ficha)}
            key={review.version + String(review.confirmed)}
            review={review}
          />
        )}
      </main>
    </div>
  );
}
