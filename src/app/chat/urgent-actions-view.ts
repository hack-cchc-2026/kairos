import { tenderLabels as labels } from "./tender-labels";
import type { AmountReview, Ficha } from "@/shared/contracts";
import { isPending } from "@/tenders/costing";
import { buyerRoles } from "@/tenders/schema";
import { fichaSections } from "./ficha-view";

type Action = NonNullable<Ficha["actions"]>[number];
type Proposal = AmountReview["proposals"][number];
type Clause = NonNullable<AmountReview["bases"]>["technical"][number];
type Blocker = NonNullable<AmountReview["blockerDetails"]>[number];

type CardInfo = {
  key: string;
  role: Action["role"];
  title: string;
  reasons: string[];
};

export type UrgentCard = CardInfo &
  (
    | { kind: "kai"; location?: string }
    | { kind: "budget"; step: "supply" | "confirm" }
    | { kind: "proposal"; proposal: Proposal; optional: boolean }
    | { kind: "clause"; clause: Clause }
    | { kind: "rubric" }
    | { kind: "tie-break" }
  );

type UrgentActions = {
  review: AmountReview;
  cards: UrgentCard[];
  count: number;
};

const budget = "budget.available";
const tieBreak = "criteria.tieBreak";
const rubric = "rubric:c-technical";

const minimumContent = new Map([
  ["la forma de pago", "general.contract.paymentTerms"],
  ["el contacto del comprador", "general.buyer.contact"],
  ["las Partidas", "items"],
  ["los Requisitos", "requisites"],
  ["los Criterios de evaluación", "criteria"],
  ["el Cronograma", "schedule"],
  ["el Presupuesto disponible", budget],
  ["las bases administrativas", "bases.administrative"],
  ["las bases técnicas", "bases.technical"],
  ["los Anexos", "annexes"],
]);

const findingPrefix = "Hallazgo bloqueante: ";
const pendingPrefix = "Dato pendiente: ";

function findingLocation(reason: string, key: string) {
  const missing =
    /^Las Bases no incluyen (.+), parte del contenido mínimo\.$/u.exec(reason);
  if (missing) return minimumContent.get(missing[1]);
  if (key.startsWith("tie-break")) return tieBreak;
  if (key.startsWith("closing-date")) return "schedule.closing";
  return undefined;
}

const findingRule = (key: string) => key.replace(/^findings\./u, "");

function add(cards: Map<string, UrgentCard>, card: UrgentCard) {
  const existing = cards.get(card.key);
  if (!existing) {
    cards.set(card.key, card);
    return;
  }
  for (const reason of card.reasons) {
    if (!existing.reasons.includes(reason)) existing.reasons.push(reason);
  }
}

function kai(
  key: string,
  reason: string,
  role: Action["role"],
  location?: string,
): UrgentCard {
  const root = location?.split(".")[0] ?? "";
  return {
    kind: "kai",
    key,
    role,
    title:
      labels.get(location ?? "") ??
      labels.get(root) ??
      "Borrador de la Licitación",
    reasons: [reason],
    location,
  };
}

function actionCard(action: Pick<Action, "key" | "reason" | "role">) {
  const rule = findingRule(action.key);
  const location = findingLocation(action.reason, rule);
  if (rule.startsWith("schedule-order")) {
    return kai(action.key, action.reason, action.role, "schedule");
  }
  const [, affected] = rule.split(":");
  return kai(
    location ?? action.key,
    action.reason,
    action.role,
    location ?? (affected || undefined),
  );
}

function clauseCards(
  cards: Map<string, UrgentCard>,
  clauses: Clause[],
  part: string,
  covered: Set<string>,
) {
  clauses.forEach((clause, index) => {
    if (clause.refersTo || !isPending(clause.text)) return;
    const { role, reason } = clause.text.pending;
    add(cards, {
      kind: "clause",
      key: "clause:" + clause.id,
      title: clause.title,
      reasons: [reason],
      role,
      clause,
    });
    covered.add(`bases.${part}.${index}.text`);
  });
}

function directInputs(review: AmountReview, cards: Map<string, UrgentCard>) {
  const covered = new Set([budget, "budget"]);
  clauseCards(cards, review.bases?.technical ?? [], "technical", covered);
  clauseCards(
    cards,
    review.bases?.administrative ?? [],
    "administrative",
    covered,
  );

  const definition = review.rubric;
  if (definition) {
    const path = `criteria.items.${definition.criterionIndex}.formula`;
    covered.add(path);
    add(
      cards,
      definition.sections.length
        ? {
            kind: "rubric",
            key: rubric,
            title: "Pauta de la Propuesta técnica",
            reasons: [definition.reason],
            role: "procurement",
          }
        : kai(
            rubric,
            definition.reason +
              " Faltan las Secciones técnicas para armar la pauta.",
            "procurement",
            "technicalOffer",
          ),
    );
  }

  if (review.tieBreak?.saved === null) {
    covered.add(tieBreak);
    add(cards, {
      kind: "tie-break",
      key: tieBreak,
      title: "Regla de desempate",
      reasons: [
        "Los Criterios de evaluación necesitan una regla de desempate vigente.",
      ],
      role: "procurement",
    });
  }
  return covered;
}

function budgetOwner(pending: { role: Action["role"] } | null) {
  return pending?.role ?? "finance";
}

function addBudget(
  review: AmountReview,
  ficha: Ficha,
  cards: Map<string, UrgentCard>,
) {
  if (review.amount !== null && review.confirmed) return;
  const current = ficha.data.budget?.available;
  const pending = isPending(current) ? current.pending : null;
  const missing = review.amount === null;
  const reason = missing
    ? (pending?.reason ?? "Falta el Presupuesto disponible de la Licitación.")
    : "El Presupuesto disponible vigente necesita tu confirmación.";
  add(cards, {
    kind: "budget",
    step: missing ? "supply" : "confirm",
    key: budget,
    title: "Presupuesto disponible",
    role: missing ? budgetOwner(pending) : "procurement",
    reasons: [reason],
  });
}

function addProposals(review: AmountReview, cards: Map<string, UrgentCard>) {
  const findings = new Set<string>();
  for (const proposal of review.proposals) {
    const optional = proposal.key.startsWith("guarantee:");
    add(cards, {
      kind: "proposal",
      key: proposal.key,
      title: optional
        ? "Garantía de fiel cumplimiento"
        : "Corregir los Criterios de evaluación",
      reasons: [proposal.finding],
      role: optional ? "legal" : "procurement",
      proposal,
      optional,
    });
    findings.add(proposal.finding);
  }
  return findings;
}

function addFinding(
  card: UrgentCard,
  cards: Map<string, UrgentCard>,
  covered: Set<string>,
  proposed: Set<string>,
) {
  if (
    covered.has(card.key) ||
    card.reasons.some((reason) => proposed.has(reason))
  )
    return;
  add(cards, card);
}

function blockerCard({ path, message }: Blocker) {
  const pending = message.startsWith(pendingPrefix);
  const owner = buyerRoles.find((role) =>
    message.startsWith(pendingPrefix + role + "."),
  );
  const detail = message.slice(message.indexOf(".") + 1).trim();
  const location = labels.get(path);
  const reason = pending
    ? detail ||
      (location
        ? "Falta completar este dato."
        : "Falta completar el dato indicado.")
    : location && message === `Falta ${path}.`
      ? `Falta completar ${location}.`
      : message;
  return kai(path, reason, owner ?? "procurement", path);
}

function addBlockers(
  review: AmountReview,
  cards: Map<string, UrgentCard>,
  covered: Set<string>,
  proposed: Set<string>,
  actions: Action[],
) {
  const represented = new Set(actions.map((action) => action.reason));
  const blockers =
    review.blockerDetails ??
    review.blockers.map((message) => ({ path: message, message }));
  for (const blocker of blockers) {
    if (blocker.message.startsWith(findingPrefix)) {
      const reason = blocker.message.slice(findingPrefix.length);
      if (represented.has(reason)) continue;
      addFinding(
        actionCard({
          key: blocker.path,
          role: "procurement",
          reason,
        }),
        cards,
        covered,
        proposed,
      );
      continue;
    }
    if (!covered.has(blocker.path)) add(cards, blockerCard(blocker));
  }
}

function describeFields(ficha: Ficha, cards: Map<string, UrgentCard>) {
  for (const section of fichaSections(ficha)) {
    for (const row of section.rows) {
      for (const path of row.paths) {
        const card = cards.get(path);
        if (card?.kind !== "kai") continue;
        card.title = section.title + " · " + row.label;
        if (row.shown.kind === "pending") {
          card.role = row.shown.role;
          card.reasons = [row.shown.reason];
        }
      }
    }
  }
}

export function urgentActionsOf(ficha: Ficha | null): UrgentActions | null {
  if (ficha?.status !== "draft" || !ficha.amountReview) return null;

  const review = ficha.amountReview;
  const cards = new Map<string, UrgentCard>();
  addBudget(review, ficha, cards);
  const covered = directInputs(review, cards);
  const proposed = addProposals(review, cards);
  const actions = ficha.actions ?? [];
  for (const action of actions) {
    if (action.key.startsWith("amount:")) continue;
    addFinding(actionCard(action), cards, covered, proposed);
  }
  addBlockers(review, cards, covered, proposed, actions);

  describeFields(ficha, cards);
  const list = [...cards.values()];
  return {
    review,
    cards: list,
    count: list.filter((card) => card.kind !== "proposal" || !card.optional)
      .length,
  };
}
