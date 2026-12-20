"use client";
import { useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import type { AmountReview } from "@/shared/contracts";
import { blockerLabels } from "./blocker-labels";
import { api, checked } from "../network";
import { useReviewWrite, type InlineReview } from "./use-review-write";

type Action = "edit" | "confirm" | "publish";
async function write(review: AmountReview, action: Action, value: string) {
  const param = { id: review.conversationId };
  const { version, amount } = review;
  const target = api.conversations[":id"];
  switch (action) {
    case "edit":
      return checked(
        target.amount.$put({ param, json: { version, amount: Number(value) } }),
      );
    case "confirm":
      if (amount === null)
        throw new Error("Guarda el monto antes de confirmar.");
      return checked(
        target.amount.confirm.$post({
          param,
          json: { version, amount, confirmed: true },
        }),
      );
    case "publish":
      return checked(target.publish.$post({ param, json: { version } }));
  }
}

function Consent({ submit }: { submit: () => void }) {
  const [selected, setSelected] = useState(false);
  return (
    <Field>
      <FieldLabel className="min-h-11 cursor-pointer">
        <input
          type="checkbox"
          className="size-5 shrink-0 accent-primary"
          checked={selected}
          onChange={(event) => setSelected(event.target.checked)}
        />
        Confirmo el monto de la nueva Licitación
      </FieldLabel>
      <Button
        type="button"
        variant="outline"
        className="min-h-11"
        disabled={!selected}
        onClick={submit}
      >
        Confirmar monto
      </Button>
    </Field>
  );
}

function Confirmation({
  review,
  dirty,
  submit,
}: {
  review: AmountReview;
  dirty: boolean;
  submit: () => void;
}) {
  if (dirty) return <p>Guarda el nuevo monto y vuelve a confirmarlo.</p>;
  if (review.amount === null)
    return <p>Ingresa el Presupuesto disponible para confirmar.</p>;
  if (review.confirmed) return <p role="status">Monto confirmado.</p>;
  return <Consent key={review.version} submit={submit} />;
}

const results: Record<Action, string> = {
  edit: "Monto guardado. Revisa el monto vigente y confírmalo.",
  confirm: "Monto confirmado.",
  publish: "Licitación publicada.",
};

const subscribe = () => () => {};
export function FinalAmount({
  review,
  fields,
  inline,
}: {
  review: AmountReview;
  fields?: ReadonlyMap<string, string>;
  inline?: InlineReview;
}) {
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const initial = String(review.amount ?? "");
  const [value, setValue] = useState(initial);
  const { error, busy, save } = useReviewWrite(inline);
  const dirty = initial !== value;

  const submit = (action: Action) =>
    save(() => write(review, action, value), results[action]);
  return (
    <form onSubmit={(event) => event.preventDefault()}>
      <fieldset disabled={busy || !hydrated} className="min-w-0">
        {!inline && (
          <legend className="mb-4 font-medium">
            Presupuesto disponible de la nueva Licitación
          </legend>
        )}
        <FieldGroup>
          <p className="rounded-lg bg-accent p-4 text-xl font-semibold text-accent-foreground">
            {review.amount === null
              ? "Monto pendiente"
              : "$" + review.amount.toLocaleString("es-CL") + " CLP"}
          </p>
          <Field>
            <FieldLabel htmlFor="amount">Monto en pesos</FieldLabel>
            <Input
              id="amount"
              className="min-h-11"
              inputMode="numeric"
              pattern="[0-9]+"
              required
              value={value}
              onChange={(event) => setValue(event.target.value)}
            />
            <Button
              variant="outline"
              className="min-h-11"
              type="button"
              disabled={!dirty || !/^\d+$/.test(value)}
              onClick={() => submit("edit")}
            >
              Guardar monto
            </Button>
          </Field>
          <Confirmation
            review={review}
            dirty={dirty}
            submit={() => submit("confirm")}
          />
          {!inline && <PublicationBlockers review={review} fields={fields} />}
          <p className="text-sm text-muted-foreground">
            Confirmar el monto no publica la Licitación. La publicación solo se
            realiza en esta plataforma.
          </p>
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {!inline && (
            <Button
              className="min-h-11"
              disabled={!canPublish(review, dirty)}
              type="button"
              onClick={() => submit("publish")}
            >
              Publicar Licitación
            </Button>
          )}
        </FieldGroup>
      </fieldset>
    </form>
  );
}

function canPublish(review: AmountReview, dirty: boolean) {
  return review.confirmed && !dirty && review.blockers.length === 0;
}

function PublicationBlockers({
  review,
  fields,
}: {
  review: AmountReview;
  fields?: ReadonlyMap<string, string>;
}) {
  if (!review.blockers.length) return null;
  return (
    <div className="grid gap-1 text-sm">
      <p>
        Aún hay requisitos pendientes para publicar. Revisa la Ficha, las Bases
        y los Anexos.
      </p>
      <ul className="list-disc pl-5" aria-label="Pendientes para publicar">
        {blockerLabels(review, fields).map((blocker, index) => (
          <li key={index + ":" + blocker} className="break-words">
            {blocker}
          </li>
        ))}
      </ul>
    </div>
  );
}
