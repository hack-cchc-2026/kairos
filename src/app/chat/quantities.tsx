"use client";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  quantityTotals,
  type QuantityCheck,
  type QuantityRow,
} from "@/tenders/quantities";
import { api, checked } from "./network";

const number = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 3 });

function QuantityForm({
  id,
  row,
  saved,
}: {
  id: string;
  row: QuantityRow;
  saved: () => Promise<void>;
}) {
  const [value, setValue] = useState(
    row.quantity === null ? "" : String(row.quantity),
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const quantity = Number(value.replace(",", "."));
  const valid = value !== "" && Number.isFinite(quantity) && quantity > 0;

  return (
    <form
      className="grid gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        setError(null);
        start(async () => {
          try {
            await checked(
              api.conversations[":id"].quantity.$put({
                param: { id },
                json: { row, quantity },
              }),
            );
            await saved();
          } catch (caught: unknown) {
            setError(
              caught instanceof Error ? caught.message : "No se pudo guardar.",
            );
          }
        });
      }}
    >
      <Field>
        <FieldLabel htmlFor={"quantity-" + row.index}>
          {row.description} ({row.unit}) · pág. {row.source.page}
        </FieldLabel>
        <div className="flex flex-wrap gap-2">
          <Input
            id={"quantity-" + row.index}
            inputMode="decimal"
            className="min-h-11 w-40"
            value={value}
            placeholder="Ilegible"
            onChange={(event) => setValue(event.target.value)}
          />
          <Button
            type="submit"
            variant="outline"
            className="min-h-11"
            disabled={!valid || pending || quantity === row.quantity}
          >
            Guardar cantidad
          </Button>
        </div>
      </Field>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
    </form>
  );
}

// The buyer corrects a scanned quantity; a later reconstruction keeps it.
export function Quantities({
  id,
  rows,
  checks,
  refresh,
}: {
  id: string;
  rows: QuantityRow[];
  checks: QuantityCheck[];
  refresh: (id: string) => Promise<void>;
}) {
  if (!rows.length) return null;
  return (
    <section className="grid gap-3 rounded-lg border p-4">
      <h2 className="font-semibold">Cantidades escaneadas</h2>
      <p className="text-sm text-muted-foreground">
        Corrige una cantidad ilegible o mal leída. KAI la conserva al volver a
        leer los archivos.
      </p>
      {rows.map((row) => (
        <QuantityForm
          key={row.index + ":" + String(row.quantity)}
          id={id}
          row={row}
          saved={() => refresh(id)}
        />
      ))}
      <ul className="text-sm">
        {quantityTotals(rows).map((total) => (
          <li key={total.unit}>
            Suma de Partidas en {total.unit}: {number.format(total.total)}
            {total.unread > 0 && " · " + total.unread + " sin leer"}
          </li>
        ))}
      </ul>
      {checks.map((check) => (
        <Alert key={check.unit} role="alert">
          <AlertTitle>
            El total del texto no coincide en {check.unit}
          </AlertTitle>
          <AlertDescription>
            <p>
              {check.source.name}, pág. {check.source.page}: «
              {check.source.quote}»
            </p>
            <p>Aclaración al mandante: {check.question}</p>
            <p>No se reparte entre las Partidas.</p>
          </AlertDescription>
        </Alert>
      ))}
    </section>
  );
}
