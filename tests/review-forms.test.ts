import { Proposals } from "../src/app/chat/review/proposals";
import { guarantees } from "../src/tenders/obligations";
import { proposalsFor } from "../src/tenders/proposals";
import {
  conflictingBases,
  requiredBond,
  waivedBond,
} from "./guarantee-conflict";
import { createElement, type FunctionComponent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { expect, it, vi } from "vitest";
import { PendingClauses } from "../src/app/chat/review/pending-clauses";
import { RubricForm } from "../src/app/chat/review/rubric-form";
import { TieBreakForm } from "../src/app/chat/review/tie-break-form";
import { saveFailure } from "../src/app/chat/review/use-review-write";
import type { AmountReview } from "../src/shared/contracts";
import { demoTender } from "../src/tenders/demo";
import { pendingFor } from "../src/tenders/schema";

const [guarantee, fines] = demoTender.bases.administrative;
const review: AmountReview = {
  conversationId: "c1",
  revision: 4,
  proposals: [],
  guaranteeWarnings: [],
  version: "v1",
  amount: null,
  confirmed: false,
  blockers: [],
  bases: {
    technical: demoTender.bases.technical,
    administrative: [
      { ...guarantee, text: pendingFor("legal", "Fijar la garantía.") },
      fines,
    ],
  },
  annexes: [],
};
const router = {
  push: vi.fn(),
  back: vi.fn(),
  forward: vi.fn(),
  refresh: vi.fn(),
  replace: vi.fn(),
  prefetch: vi.fn(),
  bfcacheId: "test",
};
const render = (
  component: FunctionComponent<{ review: AmountReview }>,
  state: AmountReview,
) =>
  renderToStaticMarkup(
    createElement(
      AppRouterContext.Provider,
      { value: router },
      createElement(component, { review: state }),
    ),
  );

it("offers a form only for the clauses still pending, with their reason", () => {
  const markup = render(PendingClauses, review);

  expect(markup).toContain("Cláusulas pendientes (1)");
  expect(markup).toContain('aria-label="' + guarantee.title + '"');
  expect(markup).toContain("Fijar la garantía.");
  expect(markup).not.toContain('aria-label="' + fines.title + '"');
  expect(markup).not.toContain("<textarea");
  expect(markup).toMatch(
    new RegExp(
      'id="([^"]+)"[^>]*aria-label="Editar ' +
        guarantee.title +
        '"[^>]*aria-describedby="\\1-reason ',
    ),
  );
  expect(render(PendingClauses, { ...review, bases: undefined })).toBe("");
});

it("offers one sub-factor per technical section only while the rubric is pending", () => {
  expect(render(RubricForm, review)).toBe("");
  const markup = render(RubricForm, {
    ...review,
    rubric: {
      reason: "Definir la pauta.",
      sections: [
        { id: "metodologia", title: "Metodología" },
        { id: "seguridad", title: "Seguridad" },
      ],
    },
  });

  expect(markup).toContain('id="points-metodologia"');
  expect(markup).toContain('id="evidence-seguridad"');
  expect(markup).toContain('value="Metodología"');
  expect(markup).toMatch(/<button[^>]*disabled=""[^>]*>Guardar pauta/);
});

it("lets the buyer validate KAI's tie-break proposal and hides removal until a rule is saved", () => {
  const proposal = "Gana la oferta con menor plazo de ejecución.";

  expect(render(TieBreakForm, review)).toBe("");
  const pending = render(TieBreakForm, {
    ...review,
    tieBreak: { saved: null, proposal },
  });

  expect(pending).toContain("Sin regla vigente: KAI propone esta.");
  expect(pending).toContain(">" + proposal + "</p>");
  expect(pending).not.toContain("<textarea");
  expect(pending).toContain('aria-label="Editar Regla de desempate"');
  expect(pending).toMatch(/<button(?![^>]*disabled="")[^>]*>Validar desempate/);
  expect(pending).not.toContain("Quitar desempate");
});

it("keeps an unchanged saved tie-break rule from being saved again but lets the buyer remove it", () => {
  const saved = "Gana la oferta con mayor puntaje técnico.";
  const markup = render(TieBreakForm, {
    ...review,
    tieBreak: { saved, proposal: "Otra propuesta de KAI." },
  });

  expect(markup).toContain("Regla vigente. Puedes modificarla o quitarla.");
  expect(markup).toContain(">" + saved + "</p>");
  expect(markup).not.toContain("Otra propuesta de KAI.");
  expect(markup).toMatch(/<button[^>]*disabled=""[^>]*>Guardar desempate/);
  expect(markup).toMatch(/<button(?![^>]*disabled="")[^>]*>Quitar desempate/);
});

it("keeps validation off while KAI proposes an empty tie-break rule", () => {
  const markup = render(TieBreakForm, {
    ...review,
    tieBreak: { saved: null, proposal: "   " },
  });

  expect(markup).toMatch(/<button[^>]*disabled=""[^>]*>Validar desempate/);
});

it("shows the buyer why a review save failed and nothing once it succeeds", async () => {
  const conflict = "La licitación cambió. Recarga para ver la última versión.";

  expect(await saveFailure(() => Promise.reject(new Error(conflict)))).toBe(
    conflict,
  );
  expect(await saveFailure(() => Promise.reject("offline"))).toBe(
    "No se pudo guardar.",
  );
  expect(await saveFailure(() => Promise.resolve())).toBe("");
});

it("shows the rubric reason without fields or an enabled save when no technical section exists", () => {
  const markup = render(RubricForm, {
    ...review,
    rubric: { reason: "Sin secciones técnicas.", sections: [] },
  });

  expect(markup).toContain("Sin secciones técnicas.");
  expect(markup).not.toContain("<fieldset");
  expect(markup).toMatch(/<button[^>]*disabled=""[^>]*>Guardar pauta/);
});

it("keeps a cited Legal warning visible without controls after rejection", () => {
  const data = { ...demoTender, bases: conflictingBases() };
  const proposals = proposalsFor(
    data,
    new Set(),
    new Date("2026-12-19T12:00:00Z"),
  );
  const pending = render(Proposals, { ...review, proposals });
  expect(pending).toContain("Bases administrativas, cláusulas a1 y a3");
  expect(pending).not.toContain("Matriz de la Licitación anterior");
  expect(pending).toContain("Aceptar propuesta");
  expect(pending).toContain("Rechazar propuesta");
  const rejected = render(Proposals, {
    ...review,
    guaranteeWarnings: guarantees(data),
  });
  expect(rejected).toContain("Aviso para Legal · No impide publicar");
  expect(rejected).toContain(requiredBond);
  expect(rejected).toContain(waivedBond);
  expect(rejected).not.toContain("<button");
  expect(render(Proposals, review)).toBe("");
});
