"use client";
import { useId, useRef, useState, type Ref } from "react";
import { BellIcon } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import type { AmountReview, Message, Thread } from "@/shared/contracts";
import { roleLabels } from "./ficha-view";
import { FinalAmount } from "./review/final-amount";
import { PendingClause } from "./review/pending-clauses";
import { ProposalCard } from "./review/proposals";
import { RubricForm } from "./review/rubric-form";
import { TieBreakForm } from "./review/tie-break-form";
import type {
  InlineReview,
  InlineDocumentReview,
  ReviewWrite,
} from "./review/use-review-write";
import {
  actionGroups,
  recoverKaiResult,
  type ActionGroup,
  type ActionResult,
  type Receipt,
} from "./urgent-results";
import type { UrgentCard } from "./urgent-actions-view";

const headings: Record<ActionGroup, string> = {
  inputs: "Datos faltantes",
  proposals: "Propuestas por autorizar",
  decisions: "Decisiones pendientes",
};

const groupByKind: Record<UrgentCard["kind"], ActionGroup> = {
  clause: "inputs",
  kai: "inputs",
  proposal: "proposals",
  budget: "decisions",
  rubric: "decisions",
  "tie-break": "decisions",
};

function groupOf(card: UrgentCard): ActionGroup {
  if (card.kind === "budget" && card.step === "supply") return "inputs";
  return groupByKind[card.kind];
}

const instructions: Record<UrgentCard["kind"], string> = {
  budget:
    "Revisa el monto en pesos. Si lo cambias, guárdalo antes de confirmar.",
  clause: "Escribe el texto acordado para la cláusula y guárdalo.",
  kai: "Añade el dato confirmado o edita la solicitud antes de enviarla a KAI.",
  proposal: "Compara los valores y decide si autorizas el cambio.",
  rubric:
    "Completa los subfactores, puntos y evidencias de cada Sección técnica.",
  "tie-break":
    "Revisa el texto propuesto. Puedes validarlo o escribir otra regla.",
};

export function UrgentBell({
  count,
  open,
  selected,
  disabled,
  button,
}: {
  count: number;
  open: () => void;
  selected: boolean;
  disabled: boolean;
  button: Ref<HTMLButtonElement>;
}) {
  const label = `Acciones urgentes (${count})`;
  return (
    <>
      <Button
        ref={button}
        type="button"
        variant="ghost"
        size="icon"
        className="relative min-h-11 min-w-11"
        aria-label={"Abrir " + label}
        aria-pressed={selected}
        title={label}
        disabled={disabled}
        onClick={open}
      >
        <BellIcon aria-hidden />
        {count > 0 && (
          <span
            aria-hidden
            className="absolute top-0 right-0 min-w-4 rounded-full bg-primary px-1 text-[10px] leading-4 font-semibold text-primary-foreground tabular-nums"
          >
            {count > 99 ? "99+" : count}
          </span>
        )}
      </Button>
      <span className="sr-only" role="status" aria-atomic="true">
        {label}
      </span>
    </>
  );
}

type KaiRequest = (
  text: string,
  admitted: (messageId: string) => void,
) => Promise<ActionResult>;

function AskKai({
  card,
  send,
  maxChars,
}: {
  card: Extract<UrgentCard, { kind: "kai" }>;
  send: (text: string) => void;
  maxChars: number;
}) {
  const field = useId();
  const [text, setText] = useState(() => {
    const reason = card.reasons.join(" ");
    return `Revisa este pendiente de ${card.title} con los antecedentes confirmados y conserva la Licitación como borrador.\n\n${reason}`.slice(
      0,
      maxChars,
    );
  });
  return (
    <form
      className="grid gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (text.trim()) send(text.trim());
      }}
    >
      <Field>
        <FieldLabel htmlFor={field}>Mensaje a KAI</FieldLabel>
        <Textarea
          id={field}
          required
          maxLength={maxChars}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </Field>
      <Button
        type="submit"
        variant="outline"
        className="min-h-11 justify-self-start"
        disabled={text.trim() === ""}
      >
        Enviar a KAI
      </Button>
    </form>
  );
}

function Controls({
  card,
  review,
  inline,
  send,
  maxChars,
}: {
  card: UrgentCard;
  review: AmountReview;
  inline: InlineDocumentReview;
  send: (text: string) => void;
  maxChars: number;
}) {
  switch (card.kind) {
    case "budget":
      return <FinalAmount review={review} inline={inline.save} />;
    case "clause":
      return (
        <PendingClause
          review={review}
          clause={card.clause}
          reason=""
          inline={inline}
        />
      );
    case "proposal":
      return (
        <ProposalCard
          review={review}
          proposal={card.proposal}
          inline={inline.save}
        />
      );
    case "rubric":
      return <RubricForm review={review} inline={inline.save} />;
    case "tie-break":
      return <TieBreakForm review={review} inline={inline} />;
    case "kai":
      return <AskKai card={card} send={send} maxChars={maxChars} />;
  }
}

function Feedback({
  result,
  messages,
  remaining,
}: {
  result: ActionResult;
  messages: Message[];
  remaining: boolean;
}) {
  switch (result.kind) {
    case "error":
      return (
        <Alert variant="destructive">
          <AlertDescription>{result.message}</AlertDescription>
        </Alert>
      );
    case "saved":
      return (
        <div role="status" className="grid gap-1 text-sm">
          <p>{result.message}</p>
          {result.needsRefresh && (
            <p>
              No se pudo leer el borrador. Actualízalo para ver el estado
              vigente.
            </p>
          )}
        </div>
      );
    case "requested":
      return (
        <p role="status">Solicitud recibida por KAI. Esperando respuesta.</p>
      );
    case "kai": {
      const message = messages.find(({ id }) => id === result.messageId);
      return (
        <div role="status" className="grid gap-2 text-sm">
          <p>
            {remaining
              ? "KAI respondió. El borrador todavía necesita esta acción."
              : "KAI respondió. El borrador ya no muestra este pendiente."}
          </p>
          {message && <p className="whitespace-pre-wrap">{message.text}</p>}
        </div>
      );
    }
  }
}

type Edit = { key: string; phase: "editing" | "saving" };

type ActionRow =
  | {
      kind: "active";
      key: string;
      group: ActionGroup;
      card: UrgentCard;
      receipt?: Receipt;
    }
  | { kind: "finished"; key: string; group: ActionGroup; receipt: Receipt };

function isPendingRow(row: ActionRow) {
  if (row.kind === "finished") return false;
  return row.card.kind !== "proposal" || !row.card.optional;
}

function rowsOf(cards: UrgentCard[], receipts: Receipt[]): ActionRow[] {
  const byKey = new Map(receipts.map((receipt) => [receipt.key, receipt]));
  const rows = cards.map((card): ActionRow => {
    const receipt = byKey.get(card.key);
    byKey.delete(card.key);
    return {
      kind: "active",
      key: card.key,
      group: groupOf(card),
      card,
      receipt,
    };
  });
  for (const receipt of byKey.values()) {
    rows.push({
      kind: "finished",
      key: receipt.key,
      group: receipt.group,
      receipt,
    });
  }
  return rows;
}

type PanelProps = {
  cards: UrgentCard[];
  review: AmountReview;
  messages: Message[];
  turnStatus: Thread["status"];
  blocked: boolean;
  heading: Ref<HTMLHeadingElement>;
  lock: (locked: boolean) => void;
  refresh: (id: string) => Promise<UrgentCard[]>;
  requestKai: KaiRequest;
  maxChars: number;
};

type CardActions = {
  change: () => void;
  discard?: () => void;
  save: InlineReview;
  send: (text: string) => void;
  refresh: (result: ActionResult) => void;
};

function CardFields({
  card,
  actions,
  review,
  maxChars,
  disabled,
  result,
  reset,
}: {
  card: UrgentCard;
  actions: CardActions;
  review: AmountReview;
  maxChars: number;
  disabled: boolean;
  result?: ActionResult;
  reset: number;
}) {
  const needsRefresh =
    result?.kind === "requested" ||
    (result?.kind === "saved" && result.needsRefresh);
  const canRefresh = result && (result.kind === "error" || needsRefresh);
  return (
    <fieldset
      disabled={disabled}
      className="grid min-w-0 gap-2"
      onChange={actions.change}
    >
      {!needsRefresh && (
        <Controls
          key={reset}
          card={card}
          review={review}
          maxChars={maxChars}
          inline={{ save: actions.save, disabled, change: actions.change }}
          send={actions.send}
        />
      )}
      {actions.discard && (
        <Button
          type="button"
          variant="ghost"
          className="min-h-11 justify-self-start"
          onClick={actions.discard}
        >
          Descartar cambios
        </Button>
      )}
      {canRefresh && (
        <Button
          type="button"
          variant="ghost"
          className="min-h-11 justify-self-start"
          onClick={() => actions.refresh(result)}
        >
          Actualizar borrador
        </Button>
      )}
    </fieldset>
  );
}

function CardHeading({ title, role }: Pick<Receipt, "title" | "role">) {
  return (
    <div className="grid gap-1">
      <h4 className="font-medium">{title}</h4>
      <p className="text-sm text-muted-foreground">
        Responsable · {roleLabels[role]}
      </p>
    </div>
  );
}

function CardNeed({ card }: { card: UrgentCard }) {
  return (
    <>
      {card.reasons.map((reason) => (
        <p key={reason} className="text-sm">
          {reason}
        </p>
      ))}
      {card.kind === "proposal" && card.optional && (
        <p className="text-sm text-muted-foreground">
          Aviso para Jurídica · No impide publicar
        </p>
      )}
      <p className="text-sm">{instructions[card.kind]}</p>
    </>
  );
}

export function UrgentActionsPanel({
  cards,
  review,
  messages,
  turnStatus,
  blocked,
  heading,
  lock,
  refresh,
  requestKai,
  maxChars,
}: PanelProps) {
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [reset, setReset] = useState(0);
  const running = useRef(false);
  const currentReceipts = receipts.map((receipt) => ({
    ...receipt,
    result: recoverKaiResult(receipt.result, messages, turnStatus),
  }));
  const rows = Map.groupBy(
    rowsOf(cards, currentReceipts),
    ({ group }) => group,
  );

  function begin(key: string) {
    running.current = true;
    setEdit({ key, phase: "saving" });
    lock(true);
  }

  function editCard(key: string) {
    setEdit({ key, phase: "editing" });
    lock(true);
  }

  function release() {
    setEdit(null);
    lock(false);
    setReset((value) => value + 1);
  }

  function record(card: UrgentCard, result: ActionResult) {
    const receipt = {
      key: card.key,
      title: card.title,
      role: card.role,
      group: groupOf(card),
      result,
    };
    setReceipts((previous) => [
      ...previous.filter((item) => item.key !== card.key),
      receipt,
    ]);
  }

  async function reread(card: UrgentCard, result: string) {
    try {
      await refresh(review.conversationId);
    } catch {
      record(card, {
        kind: "saved",
        message: result,
        needsRefresh: true,
      });
    }
  }

  async function save(card: UrgentCard, write: ReviewWrite, result: string) {
    if (running.current) return;
    begin(card.key);
    try {
      await write();
      record(card, { kind: "saved", message: result });
      await reread(card, result);
      release();
    } catch (cause) {
      record(card, {
        kind: "error",
        message: cause instanceof Error ? cause.message : "No se pudo guardar.",
      });
      editCard(card.key);
    } finally {
      running.current = false;
    }
  }

  async function ask(card: UrgentCard, text: string) {
    if (running.current) return;
    begin(card.key);
    lock(false);
    try {
      const result = await requestKai(text, (messageId) =>
        record(card, { kind: "requested", messageId }),
      );
      record(card, result);
      if (result.kind === "error") editCard(card.key);
      else release();
    } catch (cause) {
      record(card, {
        kind: "error",
        message:
          cause instanceof Error
            ? cause.message
            : "No se pudo enviar la solicitud a KAI.",
      });
      editCard(card.key);
    } finally {
      running.current = false;
    }
  }

  async function sync(card: UrgentCard, result: ActionResult) {
    if (running.current) return;
    const keepText = edit?.key === card.key;
    begin(card.key);
    try {
      const current = await refresh(review.conversationId);
      if (result.kind !== "requested") {
        record(card, {
          kind: "saved",
          message:
            result.kind === "saved"
              ? result.message
              : "Borrador actualizado. Revisa el estado del pendiente.",
        });
      }
      if (keepText && current.some(({ key }) => key === card.key))
        editCard(card.key);
      else release();
    } catch {
      if (result.kind === "error") {
        record(card, {
          kind: "error",
          message: "No se pudo actualizar el borrador. Inténtalo de nuevo.",
        });
      }
      if (keepText) editCard(card.key);
      else release();
    }
    running.current = false;
  }

  return (
    <div className="grid min-w-0 gap-6 wrap-anywhere">
      <h2 ref={heading} tabIndex={-1} className="text-xl font-semibold">
        Acciones urgentes
      </h2>
      {cards.length === 0 && <p>No hay acciones urgentes pendientes.</p>}
      {actionGroups.map((group) => {
        const items = rows.get(group);
        if (!items) return null;
        return (
          <section key={group} className="grid gap-3">
            <h3 className="font-semibold">
              {headings[group]} ({items.filter(isPendingRow).length})
            </h3>
            {items.map((row) => {
              const { receipt } = row;
              if (row.kind === "finished") {
                return (
                  <article
                    key={row.key}
                    className="grid gap-2 rounded-lg border p-4"
                  >
                    <CardHeading
                      title={row.receipt.title}
                      role={row.receipt.role}
                    />
                    <Feedback
                      result={row.receipt.result}
                      messages={messages}
                      remaining={false}
                    />
                  </article>
                );
              }

              const { card } = row;
              const ownEdit = edit?.key === card.key ? edit : null;
              const saving = ownEdit?.phase === "saving";
              const disabled = ownEdit ? saving : blocked || edit !== null;
              return (
                <article
                  key={row.key}
                  className="grid min-w-0 gap-3 rounded-xl border bg-card p-4 text-card-foreground shadow-xs"
                >
                  <CardHeading title={card.title} role={card.role} />
                  <CardNeed card={card} />
                  <CardFields
                    card={card}
                    review={review}
                    maxChars={maxChars}
                    disabled={disabled}
                    result={receipt?.result}
                    reset={reset}
                    actions={{
                      change: () => editCard(card.key),
                      discard: ownEdit ? release : undefined,
                      save: (write, result) => {
                        void save(card, write, result);
                      },
                      send: (text) => {
                        void ask(card, text);
                      },
                      refresh: (result) => {
                        void sync(card, result);
                      },
                    }}
                  />
                  {saving && <p role="status">Procesando acción…</p>}
                  {receipt && (
                    <Feedback
                      result={receipt.result}
                      messages={messages}
                      remaining
                    />
                  )}
                </article>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}
