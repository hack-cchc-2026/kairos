"use client";
import { useState, type FormEvent, type ReactNode } from "react";
import { z } from "zod";
import type { OfferView } from "@/server/offer-thread";
import type { OfferDocument, OfferWrite } from "@/offers/schema";
import { clp } from "@/offers/company";
import { santiagoDay } from "@/offers/viability";
import {
  calibration,
  economicLines,
  economicTotal,
  forecastConsumption,
  priceFor,
  type EconomicLine,
} from "@/offers/pricing";

const decimal = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 6 });
import type { ScalarField } from "@/tenders/schema";
import {
  annexesView,
  placeNamer,
  technicalView,
  type AnnexView,
} from "@/offers/view";
import {
  annexesFrom,
  criterionNote,
  economicFrom,
  isPending,
  shown,
  technicalFrom,
  type Cell,
} from "./offer-values";
import { api } from "./network";
import { DocumentField } from "./document-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";

type Saved = (offer: OfferView) => void;

const refusal = z
  .object({
    message: z.string(),
    issues: z
      .array(z.object({ path: z.string(), message: z.string() }))
      .default([]),
  })
  .catch({ message: "No se pudo guardar.", issues: [] });
const inputTypes = {
  text: "text",
  number: "number",
  money: "number",
  date: "date",
} as const;

type FormProps = {
  offer: OfferView;
  conversationId: string;
  saved: Saved;
  dirty: (value: boolean) => void;
};
type Read = (name: string) => string;

// A part of the Oferta the person edits. Its text stays until it is saved or
// discarded, also when the save is refused, and meanwhile the workspace stays
// on this tab.
function OfferForm({
  offer,
  conversationId,
  saved,
  dirty,
  label,
  build,
  children,
}: FormProps & {
  label: string;
  build: (read: Read) => OfferWrite;
  children: ReactNode;
}) {
  const [error, setError] = useState<string[]>([]);
  const closed = offer.status === "submitted";
  const place = placeNamer(offer.tender);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const response = await api.conversations[":id"].offer.$put({
      param: { id: conversationId },
      json: {
        baseRevision: offer.revision,
        write: build((name) => String(form.get(name) ?? "")),
      },
    });

    if (response.ok) {
      const view = await response.json();
      setError([]);
      dirty(false);
      if (view) saved(view);
      return;
    }

    const { message, issues } = refusal.parse(await response.json());
    setError([
      message,
      ...issues.map((issue) => place(issue.path) + ": " + issue.message),
    ]);
  }

  return (
    <form
      onSubmit={submit}
      onInput={() => dirty(true)}
      onReset={() => {
        setError([]);
        dirty(false);
      }}
      className="grid gap-4"
    >
      {children}
      <Refusal error={error} />
      {!closed && (
        <div className="flex flex-wrap gap-2">
          <Button type="submit">{label}</Button>
          <Button type="reset" variant="outline">
            Descartar cambios
          </Button>
        </div>
      )}
    </form>
  );
}

function Refusal({ error }: { error: string[] }) {
  if (error.length === 0) return null;
  return (
    <Alert variant="destructive">
      <AlertDescription>
        {error.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </AlertDescription>
    </Alert>
  );
}

function ScalarInput({
  name,
  field,
  value,
  disabled,
}: {
  name: string;
  field: ScalarField;
  value: Cell;
  disabled: boolean;
}) {
  const current = value === undefined || isPending(value) ? "" : String(value);
  if (field.type === "boolean")
    return (
      <select
        id={name}
        name={name}
        defaultValue={current}
        disabled={disabled}
        className="h-9 rounded-md border bg-transparent px-2 text-sm"
      >
        <option value="">Sin responder</option>
        <option value="true">Sí</option>
        <option value="false">No</option>
      </select>
    );
  return (
    <Input
      id={name}
      name={name}
      type={inputTypes[field.type]}
      step={field.type === "number" ? "any" : undefined}
      defaultValue={current}
      disabled={disabled}
    />
  );
}

type TableView = Extract<AnnexView["fields"][number], { type: "table" }>;

function TableValue({
  field,
  prefix,
  closed,
}: {
  field: TableView;
  prefix: string;
  closed: boolean;
}) {
  function row(index: number) {
    return (
      <FieldGroup>
        {field.columns.map((column, n) => {
          const name = prefix + "." + index + "." + column.id;
          const value = field.rows[index]?.[n].value;
          return (
            <Field key={column.id}>
              <FieldLabel htmlFor={name}>
                {column.label}
                {column.required ? "" : " (opcional)"}
              </FieldLabel>
              <ScalarInput
                name={name}
                field={column}
                value={value}
                disabled={closed}
              />
              {isPending(value) && (
                <FieldDescription>
                  Pendiente: {value.pending.reason}
                </FieldDescription>
              )}
            </Field>
          );
        })}
      </FieldGroup>
    );
  }
  return (
    <fieldset className="grid min-w-0 gap-4">
      <legend className="font-medium">
        {field.label}
        {field.required ? "" : " (opcional)"}
      </legend>
      {field.rows.length === 0 && (
        <FieldDescription>
          {field.value === undefined ? "Sin filas" : shown(field.value)}
        </FieldDescription>
      )}
      {field.rows.map((_, index) => (
        <fieldset className="min-w-0 border-l-2 pl-3" key={index}>
          <legend className="mb-2 text-sm">Fila {index + 1}</legend>
          {row(index)}
        </fieldset>
      ))}
      {!closed && (
        <details>
          <summary className="min-h-11 cursor-pointer py-3 text-sm">
            Agregar fila
          </summary>
          {row(field.rows.length)}
        </details>
      )}
    </fieldset>
  );
}

export function AnnexesForm(props: FormProps) {
  const { offer } = props;
  const closed = offer.status === "submitted";
  const view = annexesView(offer.tender, offer.data.annexes);

  return (
    <OfferForm
      {...props}
      label="Guardar anexos"
      build={(read) => ({
        part: "annexes",
        value: annexesFrom(view, offer.data.annexes ?? {}, read),
      })}
    >
      {view.map((annex) => (
        <article key={annex.id} className="grid gap-3 rounded-lg border p-3">
          <h4 className="font-medium">{annex.title}</h4>
          <FieldGroup>
            {annex.fields.map((field) =>
              field.type === "table" ? (
                <TableValue
                  key={field.id}
                  field={field}
                  prefix={annex.id + "." + field.id}
                  closed={closed}
                />
              ) : (
                <Field key={field.id}>
                  <FieldLabel htmlFor={annex.id + "." + field.id}>
                    {field.label}
                    {field.required ? "" : " (opcional)"}
                  </FieldLabel>
                  <ScalarInput
                    name={annex.id + "." + field.id}
                    field={field}
                    value={field.value}
                    disabled={closed}
                  />
                  {isPending(field.value) && (
                    <FieldDescription>
                      Pendiente: {field.value.pending.reason}
                    </FieldDescription>
                  )}
                </Field>
              ),
            )}
          </FieldGroup>
        </article>
      ))}
    </OfferForm>
  );
}

export function TechnicalForm(props: FormProps) {
  const { offer, dirty } = props;
  const closed = offer.status === "submitted";
  const view = technicalView(offer.tender, offer.data.technical);

  return (
    <OfferForm
      {...props}
      label="Guardar oferta técnica"
      build={(read) => ({
        part: "technical",
        value: technicalFrom(view, offer.data.technical ?? {}, read),
      })}
    >
      {view.map((section) => (
        <Field key={section.id}>
          <FieldLabel htmlFor={"technical-" + section.id}>
            {section.title}
          </FieldLabel>
          <FieldDescription>{criterionNote(section)}</FieldDescription>
          <DocumentField
            id={"technical-" + section.id}
            label={section.title}
            name={section.id}
            defaultValue={
              typeof section.value === "string" ? section.value : ""
            }
            disabled={closed}
            onChange={() => dirty(true)}
          />
          {section.value !== undefined && isPending(section.value) && (
            <FieldDescription>
              Pendiente: {section.value.pending.reason}
            </FieldDescription>
          )}
        </Field>
      ))}
    </OfferForm>
  );
}

type Entry = NonNullable<OfferDocument["economic"]>[string];
type Structure = NonNullable<OfferDocument["apu"]>[string];
type SupplyPrice = ReturnType<typeof priceFor>;

const kindLabels = {
  material: "Material",
  labor: "Mano de obra",
  equipment: "Maquinaria",
} as const;

function SourceNote({ price }: { price: SupplyPrice }) {
  if (!price) return <>Sin precio: Finanzas todavía no lo valoriza.</>;
  if ("pending" in price) return <>Pendiente: {price.pending.reason}</>;
  const { source } = price;
  return source.kind === "web" ? (
    <a href={source.url} target="_blank" rel="noreferrer" className="underline">
      Precio publicado en la web, consultado el {source.retrievedOn}
    </a>
  ) : (
    <>Precio indicado por la empresa el {source.correctedOn}</>
  );
}

function Percent({
  name,
  label,
  value,
  disabled,
}: {
  name: string;
  label: string;
  value: number | undefined;
  disabled: boolean;
}) {
  return (
    <Field>
      <FieldLabel htmlFor={name}>{label}</FieldLabel>
      <Input
        id={name}
        name={name}
        type="number"
        min={0}
        max={100}
        step="any"
        defaultValue={value === undefined ? "" : String(value)}
        disabled={disabled}
      />
    </Field>
  );
}

// The structure Técnica wrote, with the price Finanzas or the person set for
// each Insumo while it still fits its kind and unit.
function ApuFields({
  line,
  structure,
  entry,
  disabled,
}: {
  line: EconomicLine;
  structure: Structure;
  entry: Entry | undefined;
  disabled: boolean;
}) {
  const id = line.id;
  const forecast = new Map(
    forecastConsumption(structure, line.quantity, entry).map((supply) => [
      supply.id,
      supply,
    ]),
  );
  return (
    <FieldGroup>
      {structure.supplies.map((supply) => {
        const price = priceFor(supply, entry);
        const name = `supply.${id}.${supply.id}`;
        const consumption = forecast.get(supply.id);
        return (
          <Field key={supply.id}>
            <FieldLabel htmlFor={name}>
              {kindLabels[supply.kind]} · {supply.description} · {supply.yield}{" "}
              {supply.unit} por unidad (CLP por {supply.unit})
            </FieldLabel>
            <Input
              id={name}
              name={name}
              type="number"
              min={0}
              step={1}
              defaultValue={
                price && "amount" in price ? String(price.amount) : ""
              }
              disabled={disabled}
            />
            <FieldDescription>
              {consumption && (
                <>
                  Consumo previsto: {decimal.format(consumption.amount)}{" "}
                  {supply.unit}
                  {consumption.load &&
                    ` · ${decimal.format(consumption.load.amount)} ${consumption.load.unit}`}
                  {consumption.cost !== null &&
                    ` · ${clp(consumption.cost)} de costo directo`}{" "}
                  para la cantidad publicada.{" "}
                </>
              )}
              <SourceNote price={price} />
            </FieldDescription>
          </Field>
        );
      })}
      <div className="grid grid-cols-2 gap-3">
        <Percent
          name={"overhead." + id}
          label="Gastos generales (%)"
          value={entry?.overheadPct}
          disabled={disabled}
        />
        <Percent
          name={"profit." + id}
          label="Utilidad (%)"
          value={entry?.profitPct}
          disabled={disabled}
        />
      </div>
    </FieldGroup>
  );
}

function priceNote(line: EconomicLine, estimated: boolean) {
  if (!estimated)
    return "Bob todavía no preparó el APU de esta Partida: pídeselo en la conversación.";

  const proposed =
    line.apuPrice === null
      ? "El APU tiene Insumos sin precio."
      : `El APU propone ${clp(line.apuPrice)}. Dejalo vacío para usarlo.`;
  return line.total === null
    ? proposed
    : `${proposed} Total de la Partida: ${clp(line.total)}.`;
}

function UnitPrice({
  line,
  estimated,
  disabled,
}: {
  line: EconomicLine;
  estimated: boolean;
  disabled: boolean;
}) {
  return (
    <Field>
      <FieldLabel htmlFor={"price." + line.id}>
        Precio unitario (CLP por {shown(line.unit)})
      </FieldLabel>
      <Input
        id={"price." + line.id}
        name={"price." + line.id}
        type="number"
        min={0}
        step={1}
        placeholder={line.apuPrice === null ? "" : String(line.apuPrice)}
        defaultValue={line.confirmed ? String(line.unitPrice) : ""}
        disabled={disabled}
      />
      <FieldDescription>{priceNote(line, estimated)}</FieldDescription>
    </Field>
  );
}

function priceStatus(line: EconomicLine) {
  if (line.confirmed) return "Precio confirmado";
  return line.unitPrice === null
    ? "Sin precio unitario"
    : "Precio por confirmar";
}

function PartidaPrice({
  line,
  structure,
  entry,
  disabled,
}: {
  line: EconomicLine;
  structure: Structure | undefined;
  entry: Entry | undefined;
  disabled: boolean;
}) {
  return (
    <article className="grid gap-3 rounded-lg border p-3">
      <h4 className="font-medium">{shown(line.description)}</h4>
      <p className="text-sm text-muted-foreground">
        {shown(line.quantity)} {shown(line.unit)} · {priceStatus(line)}
      </p>
      {structure && (
        <ApuFields
          line={line}
          structure={structure}
          entry={entry}
          disabled={disabled}
        />
      )}
      <UnitPrice
        line={line}
        estimated={structure !== undefined}
        disabled={disabled}
      />
    </article>
  );
}

export function EconomicForm(props: FormProps) {
  const { offer } = props;
  const closed = offer.status === "submitted";
  const lines = economicLines(offer.tender, offer.data);
  const total = economicTotal(lines);
  const warnings =
    total === null ? [] : calibration(total, offer.tender.budget.available);

  return (
    <OfferForm
      {...props}
      label="Confirmar precios"
      build={(read) => ({
        part: "economic",
        value: economicFrom(
          offer.tender,
          offer.data,
          read,
          santiagoDay(new Date()),
        ),
      })}
    >
      {lines.map((line) => (
        <PartidaPrice
          key={line.id}
          line={line}
          structure={offer.data.apu?.[line.id]}
          entry={offer.data.economic?.[line.id]}
          disabled={closed}
        />
      ))}
      <p className="font-medium">
        Total:{" "}
        {total === null ? "falta el precio de alguna Partida" : clp(total)}
      </p>
      {warnings.map((warning) => (
        <Alert key={warning}>
          <AlertDescription>{warning}</AlertDescription>
        </Alert>
      ))}
    </OfferForm>
  );
}

const sentOn = (instant: string) =>
  new Intl.DateTimeFormat("es-CL", {
    dateStyle: "medium",
    timeStyle: "short",
    hourCycle: "h23",
    timeZone: "America/Santiago",
  }).format(new Date(instant));

// Only the person sends, once nothing blocks it and nothing is unsaved.
export function SendOffer({
  offer,
  conversationId,
  saved,
  unsaved,
  acknowledgedIds,
}: {
  offer: OfferView;
  conversationId: string;
  saved: Saved;
  unsaved: boolean;
  acknowledgedIds: string[];
}) {
  const [error, setError] = useState<string[]>([]);
  const place = placeNamer(offer.tender);

  if (offer.submittedAt)
    return (
      <p className="text-sm">
        Oferta enviada el {sentOn(offer.submittedAt)}. Ya no se puede editar.
      </p>
    );

  async function send() {
    const response = await api.conversations[":id"].offer.submit.$post({
      param: { id: conversationId },
      json: { baseRevision: offer.revision, acknowledgedIds },
    });

    if (response.ok) {
      const view = await response.json();
      setError([]);
      if (view) saved(view);
      return;
    }

    const { message, issues } = refusal.parse(await response.json());
    setError([
      message,
      ...issues.map((issue) => place(issue.path) + ": " + issue.message),
    ]);
  }

  return (
    <div className="grid gap-2">
      <p className="text-sm text-muted-foreground">
        {unsaved
          ? "Guarda o descarta los cambios antes de enviar."
          : "Una oferta enviada no se puede editar."}
      </p>
      <div>
        <Button
          className="min-h-11"
          disabled={unsaved || offer.issues.length > 0}
          onClick={() =>
            void send().catch(() =>
              setError([
                "No se pudo confirmar el envío. Recarga la Oferta para comprobar su estado.",
              ]),
            )
          }
        >
          Enviar oferta
        </Button>
      </div>
      <Refusal error={error} />
    </div>
  );
}
