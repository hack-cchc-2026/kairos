"use client";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import type { AmountReview } from "@/shared/contracts";
import { api, checked } from "../network";
import { useReviewWrite, type InlineReview } from "./use-review-write";

type Proposal = AmountReview["proposals"][number];

export function ProposalCard({
  review,
  proposal,
  inline,
}: {
  review: AmountReview;
  proposal: Proposal;
  inline?: InlineReview;
}) {
  const { error, busy, save } = useReviewWrite(inline);
  const decide = (decision: "accept" | "reject") =>
    save(
      () =>
        checked(
          api.conversations[":id"].proposal.$put({
            param: { id: review.conversationId },
            json: {
              baseRevision: review.revision,
              key: proposal.key,
              decision,
            },
          }),
        ),
      decision === "accept"
        ? "Propuesta aceptada e incorporada."
        : "Propuesta rechazada. El borrador conserva su contenido.",
    );

  return (
    <div className={inline ? "grid gap-2" : "grid gap-2 border-t pt-3"}>
      {!inline && (
        <p className="text-sm font-medium">
          {proposal.key.startsWith("guarantee:")
            ? "Aviso para Legal · No impide publicar"
            : "Bloqueo de publicación · Abastecimiento"}
        </p>
      )}
      {!inline && <p className="font-medium break-words">{proposal.finding}</p>}
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="text-muted-foreground">Actual</dt>
        <dd className="break-words">{proposal.before}</dd>
        <dt className="text-muted-foreground">Propuesta</dt>
        <dd className="break-words">{proposal.after}</dd>
        <dt className="text-muted-foreground">Referencia</dt>
        <dd className="break-words">
          {proposal.source}
          {!inline && " (" + proposal.reference.join(", ") + ")"}
        </dd>
      </dl>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant={inline ? "default" : "outline"}
          className="min-h-11"
          disabled={busy}
          onClick={() => decide("accept")}
        >
          Aceptar propuesta
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={busy}
          onClick={() => decide("reject")}
        >
          Rechazar propuesta
        </Button>
      </div>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}

// K15: one cited correction per Hallazgo the rules can resolve. Accepting
// applies only that change and reviews again; rejecting keeps the draft.
export function Proposals({ review }: { review: AmountReview }) {
  if (!review.proposals.length && !review.guaranteeWarnings.length) return null;
  return (
    <section
      aria-labelledby="proposals-title"
      className="grid gap-2 rounded-lg border p-4"
    >
      <h2 id="proposals-title" className="font-medium">
        {review.proposals.length
          ? "Correcciones propuestas (" + review.proposals.length + ")"
          : "Revisión de garantías"}
      </h2>
      {review.guaranteeWarnings.map((warning) => (
        <article
          key={JSON.stringify(warning.citations)}
          className="grid gap-2 border-t pt-3"
        >
          <p className="text-sm font-medium">
            Aviso para Legal · No impide publicar
          </p>
          <p>{warning.description}</p>
          {warning.citations.map(({ path, quote }) => (
            <blockquote key={path + quote} className="text-sm break-words">
              {path} · «{quote}»
            </blockquote>
          ))}
        </article>
      ))}
      {review.proposals.map((proposal) => (
        <article key={proposal.key} aria-label={proposal.finding}>
          <ProposalCard review={review} proposal={proposal} />
        </article>
      ))}
    </section>
  );
}
