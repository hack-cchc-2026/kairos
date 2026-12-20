import {
  blockerLabels,
  pendingFields,
} from "../src/app/chat/review/blocker-labels";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { it, expect, vi } from "vitest";
import { FinalAmount } from "../src/app/chat/review/final-amount";
import { FichaView } from "../src/app/chat/ficha";
import type { AmountReview } from "../src/shared/contracts";
import { demoTender } from "../src/tenders/demo";
import { unconfirmedAmounts } from "../src/tenders/history";
import { findPending } from "../src/tenders/rules";
import { pendingFor } from "../src/tenders/schema";

const review: AmountReview = {
  conversationId: crypto.randomUUID(),
  revision: 1,
  proposals: [],
  guaranteeWarnings: [],
  version: crypto.randomUUID(),
  amount: 125000000,
  confirmed: false,
  blockers: [],
  bases: demoTender.bases,
  annexes: demoTender.annexes,
};
function html(state: AmountReview, fields?: ReadonlyMap<string, string>) {
  const router = {
    push: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    refresh: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
    bfcacheId: "test",
  };
  return renderToStaticMarkup(
    createElement(
      AppRouterContext.Provider,
      { value: router },
      createElement(FinalAmount, { review: state, fields }),
    ),
  );
}
it("links to the owned review and renders the amount unchecked", () => {
  const ficha = renderToStaticMarkup(
    createElement(FichaView, {
      ficha: {
        status: "draft",
        amountReview: review,
        confirmed: [],
        data: demoTender,
        pages: {},
        sources: {},
      },
    }),
  );
  expect(ficha).toContain("/chat/review?id=" + review.conversationId);
  const markup = html(review);
  expect(markup).toContain("$125.000.000 CLP");
  expect(markup).toContain('type="checkbox"');
  expect(markup).not.toContain('checked=""');
  expect(markup).toMatch(/<button[^>]*disabled=""[^>]*>Publicar Licitación/);
});
it("requires a budget and preserves other blockers after confirmation", () => {
  expect(html({ ...review, amount: null })).toContain("Monto pendiente");
  const confirmed = html({
    ...review,
    confirmed: true,
    blockers: ["Sin plazo"],
  });
  expect(confirmed).toContain("Monto confirmado");
  expect(confirmed).toMatch(/<button[^>]*disabled=""[^>]*>Publicar Licitación/);
});
it("names each blocker so the buyer knows what to complete", () => {
  const markup = html({
    ...review,
    blockers: ["Falta schedule.", "Dato pendiente: legal."],
  });
  expect(markup).toContain('aria-label="Pendientes para publicar"');
  expect(markup).toContain("Completa «Cronograma».");
  expect(markup).toContain("Dato pendiente · Jurídica");
  expect(html(review)).not.toContain("Pendientes para publicar");
});
it("asks for the budget before offering confirmation", () => {
  const markup = html({ ...review, amount: null });

  expect(markup).toContain("Ingresa el Presupuesto disponible para confirmar.");
  expect(markup).not.toContain('type="checkbox"');
  expect(markup).toContain('value=""');
});
it("enables publication only for a confirmed amount without blockers, behind the hydration guard", () => {
  const markup = html({ ...review, confirmed: true });

  expect(markup).toMatch(/<fieldset[^>]*disabled=""/);
  expect(markup).toMatch(
    /<button(?![^>]*disabled="")[^>]*>Publicar Licitación/,
  );
  expect(markup).not.toContain('type="checkbox"');
  expect(markup).toMatch(/<button[^>]*disabled=""[^>]*>Guardar monto/);
});

it("offers separate budget editing and consent inline without a publication control", () => {
  const router = {
    push: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    refresh: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
    bfcacheId: "test",
  };
  const markup = renderToStaticMarkup(
    createElement(
      AppRouterContext.Provider,
      { value: router },
      createElement(FinalAmount, { review, inline: vi.fn() }),
    ),
  );
  expect(markup).toContain("Guardar monto");
  expect(markup).toContain('type="checkbox"');
  expect(markup).not.toContain('checked=""');
  expect(markup).toMatch(/<button[^>]*disabled=""[^>]*>Confirmar monto/);
  expect(markup).not.toContain("Publicar Licitación");
});

it("distinguishes two human decisions assigned to the same role", () => {
  const pending = { pending: { role: "legal" as const, reason: "Revisar." } };
  const bases = {
    technical: [],
    administrative: ["Multas", "Garantía"].map((title, index) => ({
      id: "a" + index,
      title,
      text: pending,
      origin: { kind: "requirement" as const },
    })),
  };
  const blockers = ["Dato pendiente: legal.", "Dato pendiente: legal."];
  const markup = html({
    ...review,
    bases,
    blockers,
    blockerDetails: blockers.map((message, i) => ({
      message,
      path: "bases.administrative." + i + ".text",
    })),
  });
  expect(markup).toContain("Multas · Jurídica");
  expect(markup).toContain("Garantía · Jurídica");
  expect(markup).not.toContain("Dato pendiente: legal.");
});

it("preserves every publication finding and its specific reason in Spanish", () => {
  const blockerDetails = [
    { path: "technicalOffer", message: "Falta technicalOffer." },
    { path: "criteria.tieBreak", message: "Dato pendiente: procurement." },
    {
      path: "budget.available",
      message: "Dato pendiente: finance. Falta confirmar el monto.",
    },
    { path: "schedule", message: "Revisa la fecha de cierre." },
    { path: "other", message: "Hay una condición adicional." },
  ];
  const markup = html({
    ...review,
    confirmed: true,
    blockerDetails,
    blockers: blockerDetails.map(({ message }) => message),
  });
  expect(markup).toContain("Completa «Secciones técnicas».");
  expect(markup).toContain("Regla de desempate · Abastecimiento");
  expect(markup).toContain(
    "Presupuesto disponible · Finanzas. Falta confirmar el monto.",
  );
  expect(markup).toContain("Revisa la fecha de cierre.");
  expect(markup).toContain("Hay una condición adicional.");
  expect(markup.match(/<li /g)).toHaveLength(5);
  expect(markup).not.toMatch(/technicalOffer|procurement|finance/);
  expect(markup).toMatch(/<button[^>]*disabled=""[^>]*>Publicar Licitación/);
});

it("identifies each pending field from the Ficha without exposing its contents", () => {
  const pending = {
    pending: { role: "procurement" as const, reason: "Detalle de prueba." },
  };
  const fields = pendingFields({
    status: "draft",
    pages: {},
    sources: {},
    confirmed: [],
    data: {
      requirement: {
        objective: pending,
        scope: "Alcance definido",
        exclusions: pending,
      },
    },
  });
  expect(fields.size).toBe(2);
  const message = "Dato pendiente: procurement.";
  const labels = blockerLabels(
    {
      ...review,
      blockers: [message, message],
      blockerDetails: [
        { message, path: "requirement.objective" },
        { message, path: "requirement.exclusions" },
      ],
    },
    fields,
  );
  expect(labels).toEqual([
    "Requerimiento · Objetivo · Abastecimiento",
    "Requerimiento · Exclusiones · Abastecimiento",
  ]);
});

it("names each historical amount that still needs confirmation after the new budget is confirmed", () => {
  const blockerDetails = unconfirmedAmounts(demoTender, {
    previousTender: demoTender.previousTender.code,
    changes: [],
  });
  const amountReview = {
    ...review,
    confirmed: true,
    blockerDetails,
    blockers: blockerDetails.map(({ message }) => message),
  };
  const fields = pendingFields({
    status: "draft",
    data: demoTender,
    confirmed: [],
    pages: {},
    sources: {},
    amountReview,
  });
  const markup = html(amountReview, fields);

  for (const label of [
    "Monto estimado",
    "Monto adjudicado",
    "Montos unitarios adjudicados",
  ]) {
    expect(markup).toContain(
      `Licitación anterior · ${label} · Abastecimiento. Abastecimiento no confirmó el monto.`,
    );
  }
  expect(markup.match(/<li /g)).toHaveLength(3);
  expect(markup).toMatch(/<button[^>]*disabled=""[^>]*>Publicar Licitación/);
});

it("distinguishes schedule milestones assigned to the same team", () => {
  const missing = pendingFor("legal", "Falta el calendario de feriados.");
  const blockerDetails = findPending({
    schedule: {
      publication: missing,
      questionsStart: missing,
      questionsEnd: missing,
      answersPublication: missing,
      siteVisit: missing,
    },
  });

  expect(
    blockerLabels({
      ...review,
      blockerDetails,
      blockers: blockerDetails.map(({ message }) => message),
    }),
  ).toEqual([
    "Publicación de la Licitación · Jurídica",
    "Inicio de preguntas · Jurídica",
    "Fin de preguntas · Jurídica",
    "Publicación de respuestas · Jurídica",
    "Visita a terreno · Jurídica",
  ]);
});

it("keeps unrecognized publication rules as written", () => {
  expect(blockerLabels({ ...review, blockers: ["Falta respaldo."] })).toEqual([
    "Falta respaldo.",
  ]);
});
