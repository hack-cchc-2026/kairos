"use client";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Alert, AlertDescription } from "@/components/ui/alert";
import type { AmountReview } from "@/shared/contracts";
import { DocumentField } from "../document-field";
import { api, checked } from "../network";
import { useReviewWrite, type InlineDocumentReview } from "./use-review-write";

type TieBreak = NonNullable<AmountReview["tieBreak"]>;

const pendingCopy = {
  state:
    "Sin regla vigente: KAI propone esta. Valídala o modifícala para poder publicar.",
  submit: "Validar desempate",
};
const savedCopy = {
  state: "Regla vigente. Puedes modificarla o quitarla.",
  submit: "Guardar desempate",
};
const copyFor = (saved: string | null) =>
  saved === null ? pendingCopy : savedCopy;

function canSave(value: string, saved: string | null) {
  const text = value.trim();
  return text !== "" && text !== saved;
}

// K13: the buyer validates, changes or removes the tie-break rule. Without a
// rule the draft stays editable, but publication is refused.
export function TieBreakForm({
  review,
  inline,
}: {
  review: AmountReview;
  inline?: InlineDocumentReview;
}) {
  if (!review.tieBreak) return null;
  return (
    <TieBreakEditor review={review} rule={review.tieBreak} inline={inline} />
  );
}

function TieBreakEditor({
  review,
  rule,
  inline,
}: {
  review: AmountReview;
  rule: TieBreak;
  inline?: InlineDocumentReview;
}) {
  const field = useId();
  const initial = rule.saved ?? rule.proposal;
  const [value, setValue] = useState(initial);
  const { error, busy, save } = useReviewWrite(inline?.save);
  const submit = (text: string | null) =>
    save(
      () =>
        checked(
          api.conversations[":id"]["tie-break"].$put({
            param: { id: review.conversationId },
            json: { baseRevision: review.revision, text },
          }),
        ),
      text === null
        ? "Regla de desempate retirada."
        : "Regla de desempate guardada.",
    );

  return (
    <form
      aria-label="Regla de desempate"
      className={inline ? "grid gap-2" : "grid gap-2 rounded-lg border p-4"}
      onSubmit={(event) => {
        event.preventDefault();
        submit(value.trim());
      }}
    >
      <Field>
        <FieldLabel htmlFor={field}>Regla de desempate</FieldLabel>
        <p id={field + "-state"} className="text-sm text-muted-foreground">
          {copyFor(rule.saved).state}
        </p>
        <DocumentField
          id={field}
          label="Regla de desempate"
          describedBy={field + "-state"}
          defaultValue={initial}
          disabled={busy || inline?.disabled}
          onChange={(text) => {
            setValue(text);
            inline?.change();
          }}
        />
      </Field>
      <TieBreakActions
        saved={rule.saved}
        value={value}
        busy={busy}
        onRemove={() => submit(null)}
      />
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
    </form>
  );
}

function TieBreakActions({
  saved,
  value,
  busy,
  onRemove,
}: {
  saved: string | null;
  value: string;
  busy: boolean;
  onRemove: () => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        type="submit"
        variant="outline"
        className="min-h-11"
        disabled={busy || !canSave(value, saved)}
      >
        {copyFor(saved).submit}
      </Button>
      {saved !== null && (
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={busy}
          onClick={onRemove}
        >
          Quitar desempate
        </Button>
      )}
    </div>
  );
}
