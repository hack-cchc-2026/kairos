"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import type { AmountReview } from "@/shared/contracts";
import { api, checked } from "../network";
import { useReviewWrite, type InlineReview } from "./use-review-write";

type Row = { factor: string; points: string; evidence: string };

const initialRow = (title: string): Row => ({
  factor: title,
  points: "",
  evidence: "",
});

// The buyer defines the rubric of the technical Criterio: one sub-factor per
// technical-offer section, each all-or-nothing. KAI never scores on its own.
export function RubricForm({
  review,
  inline,
}: {
  review: AmountReview;
  inline?: InlineReview;
}) {
  const [edits, setEdits] = useState(() => new Map<string, Row>());
  const { error, busy, save } = useReviewWrite(inline);
  if (!review.rubric) return null;
  const { reason, sections } = review.rubric;
  const rows = sections.map((section) => ({
    section,
    row: edits.get(section.id) ?? initialRow(section.title),
  }));
  const complete = rows.every(
    ({ row }) =>
      row.factor.trim() !== "" &&
      /^\d+$/.test(row.points) &&
      Number(row.points) > 0 &&
      row.evidence.trim() !== "",
  );
  const change = (id: string, row: Row, key: keyof Row, value: string) =>
    setEdits((current) => new Map(current).set(id, { ...row, [key]: value }));

  return (
    <form
      aria-label="Pauta de la Propuesta técnica"
      className={inline ? "grid gap-4" : "grid gap-4 rounded-lg border p-4"}
      onSubmit={(event) => {
        event.preventDefault();
        save(
          () =>
            checked(
              api.conversations[":id"].rubric.$put({
                param: { id: review.conversationId },
                json: {
                  baseRevision: review.revision,
                  rubric: rows.map(({ section, row }) => ({
                    factor: row.factor.trim(),
                    points: Number(row.points),
                    evidence: row.evidence.trim(),
                    source: {
                      kind: "technical-section",
                      id: section.id,
                    },
                    award: { kind: "binary" },
                  })),
                },
              }),
            ),
          "Pauta guardada.",
        );
      }}
    >
      {!inline && (
        <>
          <h2 className="font-medium">Pauta de la Propuesta técnica</h2>
          <p className="text-sm text-muted-foreground">{reason}</p>
        </>
      )}
      {rows.map(({ section, row }) => (
        <fieldset key={section.id} className="grid gap-2">
          <legend className="text-sm font-medium">
            Sección «{section.title}»
          </legend>
          <Field>
            <FieldLabel htmlFor={"factor-" + section.id}>Subfactor</FieldLabel>
            <Input
              id={"factor-" + section.id}
              className="min-h-11"
              value={row.factor}
              onChange={(event) =>
                change(section.id, row, "factor", event.target.value)
              }
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={"points-" + section.id}>
              Puntos si la sección lo acredita
            </FieldLabel>
            <Input
              id={"points-" + section.id}
              className="min-h-11 w-32"
              inputMode="numeric"
              value={row.points}
              onChange={(event) =>
                change(section.id, row, "points", event.target.value)
              }
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={"evidence-" + section.id}>
              Qué debe acreditar
            </FieldLabel>
            <Input
              id={"evidence-" + section.id}
              className="min-h-11"
              value={row.evidence}
              onChange={(event) =>
                change(section.id, row, "evidence", event.target.value)
              }
            />
          </Field>
        </fieldset>
      ))}
      <Button
        type="submit"
        variant="outline"
        className="min-h-11 justify-self-start"
        disabled={busy || !complete || rows.length === 0}
      >
        Guardar pauta
      </Button>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
    </form>
  );
}
