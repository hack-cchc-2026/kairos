import { expect, it } from "vitest";
import { urgentActionsOf } from "../src/app/chat/urgent-actions-view";
import type { AmountReview, Ficha } from "../src/shared/contracts";
import { demoTender } from "../src/tenders/demo";
import { pendingFor } from "../src/tenders/schema";

const review: AmountReview = {
  conversationId: "c1",
  revision: 1,
  proposals: [],
  guaranteeWarnings: [],
  version: "v1",
  amount: 125000000,
  confirmed: false,
  blockers: [],
  bases: undefined,
  annexes: undefined,
};

function draft(changes: Partial<AmountReview> = {}): Ficha {
  return {
    status: "draft",
    confirmed: [],
    data: demoTender,
    pages: {},
    sources: {},
    amountReview: { ...review, ...changes },
    actions: [
      {
        key: "amount:125000000",
        role: "procurement",
        reason: "El monto de $125.000.000 espera tu confirmación.",
        action: "Confirmar el monto",
      },
      {
        key: "criteria-total:criteria.items",
        role: "procurement",
        reason: "Los criterios no suman 100%.",
        action: "Corregir los criterios",
      },
    ],
  };
}

const proposal = {
  key: "criteria-total:criteria.items",
  finding: "Los criterios no suman 100%.",
  before: "95%",
  after: "100%",
  source: "Matriz de la Licitación anterior",
  reference: ["previousTender.criteria.0.weight"],
};

it("counts a blocker with an actionable proposal once and excludes optional legal proposals", () => {
  const ficha = draft({
    proposals: [
      proposal,
      { ...proposal, key: "guarantee:a:b", finding: "Garantía en revisión" },
    ],
    blockers: ["Hallazgo bloqueante: Los criterios no suman 100%."],
  });

  const actions = urgentActionsOf(ficha);
  expect(actions?.count).toBe(2);
  expect(actions?.cards.map(({ kind }) => kind)).toEqual([
    "budget",
    "proposal",
    "proposal",
  ]);
});

it("preserves distinct blocked inputs with the same owner and merges the budget aliases", () => {
  const blockerDetails = [
    { path: "budget", message: "Falta budget." },
    {
      path: "findings.minimum-content-1",
      message:
        "Hallazgo bloqueante: Las Bases no incluyen el Presupuesto disponible, parte del contenido mínimo.",
    },
    { path: "schedule.opening", message: "Dato pendiente: procurement." },
    { path: "schedule.award", message: "Dato pendiente: procurement." },
  ];
  const ficha = {
    ...draft({
      amount: null,
      blockers: blockerDetails.map(({ message }) => message),
      blockerDetails,
    }),
    actions: [],
  };

  const actions = urgentActionsOf(ficha);
  expect(actions?.count).toBe(3);
  expect(actions?.cards).toEqual([
    expect.objectContaining({ kind: "budget", role: "finance" }),
    expect.objectContaining({
      kind: "kai",
      key: "schedule.opening",
      role: "procurement",
    }),
    expect.objectContaining({
      kind: "kai",
      key: "schedule.award",
      role: "procurement",
    }),
  ]);
});

it("routes an editable clause, rubric and tie-break to their existing forms", () => {
  const clause = {
    id: "guarantee",
    title: "Garantía",
    text: pendingFor("legal", "Jurídica debe fijar el texto."),
    origin: { kind: "requirement" as const },
  };
  const blockerDetails = [
    { path: "bases.administrative.0.text", message: "Dato pendiente: legal." },
    {
      path: "criteria.items.0.formula",
      message: "Dato pendiente: procurement.",
    },
    { path: "criteria.tieBreak", message: "Dato pendiente: procurement." },
  ];
  const ficha = {
    ...draft({
      confirmed: true,
      bases: { technical: [], administrative: [clause] },
      rubric: {
        reason: "Falta la pauta.",
        sections: [{ id: "s1", title: "Plan" }],
        criterionIndex: 0,
      },
      tieBreak: { saved: null, proposal: "Mayor puntaje técnico." },
      blockerDetails,
      blockers: blockerDetails.map(({ message }) => message),
    }),
    actions: [],
  };

  expect(urgentActionsOf(ficha)?.cards).toEqual([
    expect.objectContaining({ kind: "clause", clause, role: "legal" }),
    expect.objectContaining({ kind: "rubric" }),
    expect.objectContaining({ kind: "tie-break" }),
  ]);
  expect(urgentActionsOf({ ...ficha, status: "published" })).toBeNull();
});

it("keeps independent date corrections on separate cards", () => {
  const ficha = draft({ confirmed: true });
  ficha.actions = ["schedule.opening", "schedule.questionsEnd"].map((path) => ({
    key: "schedule-order:schedule.publication|" + path,
    role: "procurement",
    reason: "Corregir " + path,
    action: "Revisar el Cronograma",
  }));
  expect(urgentActionsOf(ficha)?.count).toBe(2);
});

it("names the missing datum and its reason when a buyer needs KAI", () => {
  const reason = "Indica la duración en meses.";
  const ficha = draft({
    confirmed: true,
    blockerDetails: [
      {
        path: "general.contract.durationMonths",
        message: "Dato pendiente: procurement.",
      },
    ],
  });
  const { general } = demoTender;
  ficha.actions = [];
  ficha.data = {
    ...demoTender,
    general: {
      ...general,
      contract: {
        ...general.contract,
        durationMonths: pendingFor("procurement", reason),
      },
    },
  };

  expect(urgentActionsOf(ficha)?.cards).toMatchObject([
    { kind: "kai", reasons: [reason] },
  ]);
});
