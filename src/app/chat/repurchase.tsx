import type { Section } from "@/workspace/model";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Field,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import type { ReviewEdit, ReviewView } from "@/tenders/repurchase";
import { roleLabels } from "./ficha-view";
import { DocumentField } from "./document-field";
import { api, checked } from "./network";

type Block = ReviewView["blocks"][number];
type Note = Block["notes"][number];
type Edit = ReviewEdit["edits"][number];
type Decision = NonNullable<Edit["decision"]>;
type Choose = (decision: Decision) => void;
function Proposal({ note, choose }: { note: Note; choose: Choose }) {
  if (!note.proposal) return null;
  if (note.status)
    return (
      <p>
        {note.status === "accepted"
          ? "Propuesta incorporada"
          : "Propuesta rechazada"}
      </p>
    );
  return (
    <>
      <p>
        <strong>Propuesta</strong> · {note.proposal}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          className="min-h-11"
          type="button"
          variant="outline"
          onClick={() => choose({ id: note.id, status: "accepted" })}
        >
          Incorporar propuesta
        </Button>
        <Button
          className="min-h-11"
          type="button"
          variant="outline"
          onClick={() => choose({ id: note.id, status: "rejected" })}
        >
          Rechazar propuesta
        </Button>
      </div>
    </>
  );
}
function Observation({ note, choose }: { note: Note; choose: Choose }) {
  return (
    <aside className="grid gap-2 rounded-lg border p-3 text-sm">
      <strong>Revisión de {note.role}</strong>
      <p>{note.reason}</p>
      <p className="text-muted-foreground">
        {note.article} · Verifica la versión aplicable al aprobar las Bases.
      </p>
      <Proposal note={note} choose={choose} />
    </aside>
  );
}
type Located = { block: Block; index: number };
const inlineLimit = 100;
function interviewLines(review: ReviewView) {
  const all = review.blocks.map((block, index) => ({ block, index }));
  if (all.length <= inlineLimit) return all;
  return all.filter(
    ({ block }) => block.notes.length || block.segment || block.historical,
  );
}

function Sections({
  review,
  decisions,
  choose,
  saving,
  changed,
}: {
  review: ReviewView;
  decisions: Edit[];
  choose: (edit: Edit) => void;
  saving: boolean;
  changed: () => void;
}) {
  const groups = Map.groupBy(
    interviewLines(review),
    (entry) => entry.block.source.attachmentId,
  );
  return Array.from(groups, ([id, entries]) => (
    <FieldSet key={id} className="min-w-0">
      <FieldLegend className="wrap-anywhere">
        {entries[0].block.source.name}
      </FieldLegend>
      {entries.map(({ block, index }) =>
        block.segment ? null : (
          <Field key={index}>
            <FieldLabel htmlFor={"line-" + index}>
              Texto del borrador · pág. {block.source.page}
            </FieldLabel>
            <DocumentField
              required
              name={"line-" + index}
              id={"line-" + index}
              label={"Texto del borrador · pág. " + block.source.page}
              defaultValue={block.current}
              disabled={saving}
              onChange={changed}
            />
            <p className="text-sm wrap-anywhere text-muted-foreground">
              Original · {block.source.quote}
            </p>
            {block.historical && (
              <strong>{block.historical} · Solo como antecedente</strong>
            )}
            {block.notes.map((note) => (
              <Observation
                key={note.id}
                note={withDecision(note, index, decisions)}
                choose={(decision) => choose({ index, decision })}
              />
            ))}
          </Field>
        ),
      )}
      <Segments entries={entries} />
    </FieldSet>
  ));
}
function withDecision(note: Note, index: number, decisions: Edit[]) {
  const selected = decisions.find(
    (d) => d.index === index && d.decision?.id === note.id,
  );
  return { ...note, status: selected?.decision?.status ?? note.status };
}
function Segments({ entries }: { entries: Located[] }) {
  const rows = entries.flatMap(({ block, index }) => {
    const s = block.segment;
    if (!s) return [];
    return [
      <tr key={index} className="border-t">
        <th scope="row">{s.description}</th>
        <td className="p-2">
          <Input
            required
            type="number"
            step="any"
            min="0.001"
            name={"line-" + index}
            className="min-h-11"
            aria-label={s.description + " en metros"}
            defaultValue={s.quantity}
          />
        </td>
        <td>
          <span>{block.source.quote}</span> · pág. {block.source.page}
        </td>
      </tr>,
    ];
  });
  if (!rows.length) return null;
  return (
    <table className="w-full table-fixed text-left text-sm">
      <caption>Tramos de la Licitación</caption>
      <thead>
        <tr>
          <th>Tramo</th>
          <th>Metros</th>
          <th>Original</th>
        </tr>
      </thead>
      <tbody>{rows}</tbody>
    </table>
  );
}
function Answers({ review }: { review: ReviewView }) {
  const a = review.answers;
  return (
    <FieldSet>
      <FieldLegend>
        {review.interview.closed ? "Entrevista cerrada" : "Entrevista abierta"}
      </FieldLegend>
      {review.asked && (
        <>
          <p>
            {review.interview.pending.length} Pendientes · Para cerrar, deja
            como máximo dos.
          </p>
          {review.interview.pending.map((p) => (
            <p className="text-sm" key={p.key}>
              {p.label} · {roleLabels[p.role]}
            </p>
          ))}
        </>
      )}
      <Field>
        {review.previousObjective ? (
          <>
            <p>Objetivo anterior · {review.previousObjective}</p>
            <FieldLabel htmlFor="objective">
              Nuevo objetivo (opcional)
            </FieldLabel>
          </>
        ) : (
          <FieldLabel htmlFor="objective">Objetivo</FieldLabel>
        )}
        <Input
          className="min-h-11"
          name="objective"
          id="objective"
          defaultValue={a.objective}
        />
      </Field>
      {review.asked && (
        <>
          <Field>
            <FieldLabel htmlFor="removal">
              Retiro extraordinario por el aluvión de 2025
            </FieldLabel>
            <select
              className="min-h-11 rounded-md border bg-background"
              name="removal"
              id="removal"
              defaultValue={a.removal}
            >
              <option value="">Por definir</option>
              <option>Incluir</option>
              <option>Excluir</option>
            </select>
          </Field>
          <Field>
            <FieldLabel htmlFor="scope">Tramos de la limpieza</FieldLabel>
            <Input
              className="min-h-11"
              name="scope"
              id="scope"
              defaultValue={a.scope}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="visit">Nueva visita a terreno</FieldLabel>
            <Input
              className="min-h-11"
              name="visit"
              type="date"
              id="visit"
              defaultValue={a.visit}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="budget">
              Presupuesto disponible en pesos
            </FieldLabel>
            <Input
              className="min-h-11"
              name="budget"
              type="number"
              min={1}
              id="budget"
              defaultValue={a.budget}
            />
          </Field>
        </>
      )}
    </FieldSet>
  );
}
function fieldText(block: Block, field: string) {
  const segment = block.segment;
  if (!segment) return field;
  if (String(segment.quantity) === field) return block.current;
  return segment.description + " | " + field.replace(".", ",") + " m";
}
export function patch(
  form: FormData,
  review: ReviewView,
  decisions: Edit[],
): ReviewEdit {
  const edits: Edit[] = [];
  review.blocks.forEach((b, index) => {
    const value = form.get("line-" + index);
    if (value === null) return;
    const current = fieldText(b, String(value));
    if (current !== b.current) edits.push({ index, current });
  });
  return {
    revision: review.revision,
    replaceAnswers: !review.materialsOnly,
    answers: interviewAnswers(form),
    edits: [...edits, ...decisions],
  };
}
function copyTextAnswers(form: FormData, answers: ReviewEdit["answers"]) {
  for (const key of ["objective", "scope", "visit"] as const)
    if (form.get(key)) answers[key] = String(form.get(key));
}
function interviewAnswers(form: FormData) {
  const removal = form.get("removal");
  const answers: ReviewEdit["answers"] = {};
  if (removal === "Incluir" || removal === "Excluir") answers.removal = removal;
  copyTextAnswers(form, answers);
  if (form.get("budget")) answers.budget = Number(form.get("budget"));
  return answers;
}
export function missingText(form: FormData, review: ReviewView) {
  return interviewLines(review).some(
    ({ block, index }) =>
      !block.segment && !String(form.get("line-" + index) ?? "").trim(),
  );
}
type Props = {
  id: string;
  review: ReviewView;
  lock: (dirty: boolean) => void;
  refresh: (id: string) => Promise<void>;
};
function Repurchase({ id, review, lock, refresh }: Props) {
  const [decisions, setDecisions] = useState<Edit[]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  async function save(form: FormData) {
    setSaving(true);
    try {
      await checked(
        api.conversations[":id"].review.$put({
          param: { id },
          json: patch(form, review, decisions),
        }),
      );
      await refresh(id);
      lock(false);
    } catch (e) {
      setError(String(e));
    } finally {
      setSaving(false);
    }
  }
  return (
    <form
      className="min-w-0"
      onChange={() => lock(true)}
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        if (missingText(form, review))
          return setError("Escribe el texto de cada pasaje antes de guardar.");
        setError("");
        void save(form);
      }}
      onReset={() => {
        setDecisions([]);
        setError("");
        lock(false);
      }}
    >
      <fieldset disabled={saving} className="min-w-0">
        <FieldGroup>
          {!review.materialsOnly && <Answers review={review} />}
          {review.warnings.map((message, index) => (
            <p className="wrap-anywhere" key={index}>
              {message}
            </p>
          ))}
          {review.blocks.length > inlineLimit && (
            <p>
              Abre cada documento en Antecedentes para editar sus páginas. Aquí
              puedes revisar las observaciones y los tramos.
            </p>
          )}
          <Sections
            review={review}
            decisions={decisions}
            choose={(edit) => {
              setDecisions([...decisions, edit]);
              lock(true);
            }}
            saving={saving}
            changed={() => lock(true)}
          />
          {review.asked && (
            <p className="text-sm">
              Contrasta las sugerencias con el{" "}
              <a
                className="underline"
                href="https://www.bcn.cl/leychile/navegar?idNorma=1209290"
                target="_blank"
                rel="noreferrer"
              >
                D.S. 661
              </a>{" "}
              y la{" "}
              <a
                className="underline"
                href="https://www.bcn.cl/leychile/navegar?idNorma=213004"
                target="_blank"
                rel="noreferrer"
              >
                Ley 19.886
              </a>
              . Guarda para aplicar tus decisiones.
            </p>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <Button className="min-h-11" type="submit">
              Guardar cambios
            </Button>
            <Button className="min-h-11" type="reset" variant="outline">
              Descartar cambios
            </Button>
          </div>
        </FieldGroup>
      </fieldset>
    </form>
  );
}

export function ReviewArea({
  id,
  ficha,
  refresh,
  lock,
}: Omit<Props, "review" | "id"> & {
  id: string | null;
  ficha: import("@/shared/contracts").Ficha;
}) {
  if (!id || !ficha.review || ficha.status !== "draft") return null;
  return (
    <Repurchase
      key={ficha.review.revision}
      id={id}
      review={ficha.review}
      refresh={refresh}
      lock={lock}
    />
  );
}

export function filePages(
  review: ReviewView,
  attachmentId: string,
  sections?: Section[],
) {
  const shown = new Set(sections?.map((section) => section.id));
  const own = review.blocks.flatMap((block, index) =>
    block.source.attachmentId === attachmentId &&
    (!sections || shown.has("page-" + block.source.page))
      ? [{ block, index }]
      : [],
  );
  return Array.from(
    Map.groupBy(own, ({ block }) => block.source.page),
    ([page, lines]) => ({ page, lines }),
  );
}

export function filePatch(form: FormData, review: ReviewView): ReviewEdit {
  const edits = review.blocks.flatMap((block, index) => {
    const field = form.get("line-" + index);
    return field === null || field === block.current
      ? []
      : [{ index, current: String(field) }];
  });
  return { revision: review.revision, answers: {}, edits };
}

type Page = ReturnType<typeof filePages>[number];
function FilePage({ id, review, page, lock, refresh }: Props & { page: Page }) {
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  async function save(form: FormData) {
    setSaving(true);
    try {
      await checked(
        api.conversations[":id"].review.$put({
          param: { id },
          json: filePatch(form, review),
        }),
      );
      await refresh(id);
      lock(false);
    } catch (e) {
      setError(String(e));
    } finally {
      setSaving(false);
    }
  }
  return (
    <form
      className="min-w-0"
      onChange={() => lock(true)}
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        if (
          page.lines.some(
            ({ index }) => !String(form.get("line-" + index)).trim(),
          )
        )
          return setError("Escribe el texto de cada línea antes de guardar.");
        setError("");
        void save(form);
      }}
      onReset={() => {
        setError("");
        lock(false);
      }}
    >
      <fieldset disabled={saving} className="min-w-0">
        <FieldGroup>
          {page.lines.map(({ block, index }, position) => (
            <Field key={index}>
              <FieldLabel htmlFor={"line-" + index}>
                Línea {position + 1}
              </FieldLabel>
              <DocumentField
                required
                name={"line-" + index}
                id={"line-" + index}
                label={"Línea " + (position + 1) + " · pág. " + page.page}
                defaultValue={block.current}
                disabled={saving}
                onChange={() => lock(true)}
              />
              <p className="text-sm wrap-anywhere text-muted-foreground">
                Original · {block.source.quote}
              </p>
            </Field>
          ))}
          {error && <p role="alert">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <Button className="min-h-11" type="submit">
              Guardar cambios
            </Button>
            <Button className="min-h-11" type="reset" variant="outline">
              Descartar cambios
            </Button>
          </div>
        </FieldGroup>
      </fieldset>
    </form>
  );
}

export function RecoveredFile({
  id,
  ficha,
  attachmentId,
  sections,
  refresh,
  lock,
}: Omit<Props, "review" | "id"> & {
  id: string | null;
  ficha: import("@/shared/contracts").Ficha;
  attachmentId: string;
  sections?: Section[];
}) {
  if (!id || !ficha.review || ficha.status !== "draft") return null;
  return (
    <PageEditor
      sections={sections}
      id={id}
      review={ficha.review}
      attachmentId={attachmentId}
      refresh={refresh}
      lock={lock}
    />
  );
}

function PageEditor({
  id,
  review,
  attachmentId,
  sections,
  refresh,
  lock,
}: Props & { attachmentId: string; sections?: Section[] }) {
  const [chosen, setChosen] = useState(1);
  const [dirty, setDirty] = useState(false);
  const pages = filePages(review, attachmentId, sections);
  const page = pages.find((p) => p.page === chosen) ?? pages[0];
  if (!page) return null;
  const mark = (value: boolean) => {
    setDirty(value);
    lock(value);
  };
  const select = "page-" + attachmentId;
  return (
    <div className="grid min-w-0 gap-4">
      <Field>
        <FieldLabel htmlFor={select}>Página</FieldLabel>
        <select
          className="min-h-11 rounded-md border bg-background"
          id={select}
          value={page.page}
          disabled={dirty}
          aria-describedby={dirty ? select + "-locked" : undefined}
          onChange={(event) => setChosen(Number(event.target.value))}
        >
          {pages.map((p) => (
            <option key={p.page} value={p.page}>
              Página {p.page}
            </option>
          ))}
        </select>
        {dirty && (
          <p id={select + "-locked"} className="text-sm text-muted-foreground">
            Guarda o descarta los cambios para cambiar de página.
          </p>
        )}
      </Field>
      <FilePage
        key={review.revision + ":" + page.page}
        id={id}
        review={review}
        page={page}
        lock={mark}
        refresh={refresh}
      />
    </div>
  );
}
