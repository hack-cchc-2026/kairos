"use client";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { isPending } from "@/tenders/costing";
import type { AmountReview } from "@/shared/contracts";
import { DocumentField } from "../document-field";
import { api, checked } from "../network";
import { useReviewWrite, type InlineDocumentReview } from "./use-review-write";

type Clause = NonNullable<AmountReview["bases"]>["technical"][number];

export function PendingClause({
  review,
  clause,
  reason,
  inline,
}: {
  review: AmountReview;
  clause: Clause;
  reason: string;
  inline?: InlineDocumentReview;
}) {
  const [value, setValue] = useState("");
  const { error, busy, save } = useReviewWrite(inline?.save);
  const field = useId();
  const submit = () =>
    save(
      () =>
        checked(
          api.conversations[":id"].clause.$put({
            param: { id: review.conversationId },
            json: {
              clauseId: clause.id,
              baseRevision: review.revision,
              text: value.trim(),
            },
          }),
        ),
      "Cláusula guardada.",
    );

  return (
    <form
      aria-label={clause.title}
      className="grid gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <Field>
        <FieldLabel htmlFor={field}>
          {inline ? "Texto de la cláusula" : clause.title}
        </FieldLabel>
        {!inline && (
          <p id={field + "-reason"} className="text-sm text-muted-foreground">
            {reason}
          </p>
        )}
        <DocumentField
          id={field}
          label={clause.title}
          describedBy={inline ? undefined : field + "-reason"}
          defaultValue=""
          disabled={busy || inline?.disabled}
          onChange={(text) => {
            setValue(text);
            inline?.change();
          }}
        />
      </Field>
      <Button
        type="submit"
        variant="outline"
        className="min-h-11 justify-self-start"
        disabled={busy || value.trim() === ""}
      >
        Guardar cláusula
      </Button>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
    </form>
  );
}

// Clauses the drafting left for a person, such as guarantees and fines. The
// buyer writes them here; KAI never fills a legal value on its own.
export function PendingClauses({ review }: { review: AmountReview }) {
  const pending = [
    ...(review.bases?.technical ?? []),
    ...(review.bases?.administrative ?? []),
  ].flatMap((clause) =>
    !clause.refersTo && isPending(clause.text)
      ? [{ clause, reason: clause.text.pending.reason }]
      : [],
  );
  if (!pending.length) return null;
  return (
    <section
      aria-labelledby="pending-clauses"
      className="grid gap-4 rounded-lg border p-4"
    >
      <h2 id="pending-clauses" className="font-medium">
        Cláusulas pendientes ({pending.length})
      </h2>
      {pending.map(({ clause, reason }) => (
        <PendingClause
          key={clause.id + ":" + review.revision}
          review={review}
          clause={clause}
          reason={reason}
        />
      ))}
    </section>
  );
}
