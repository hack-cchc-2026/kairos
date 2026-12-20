import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { expect, it } from "vitest";
import { Workspace } from "../src/app/chat/workspace";
import { UrgentActionsPanel } from "../src/app/chat/urgent-actions-panel";
import { urgentActionsOf } from "../src/app/chat/urgent-actions-view";
import type { ActionResult } from "../src/app/chat/urgent-results";
import type { AmountReview, Ficha } from "../src/shared/contracts";
import { demoTender } from "../src/tenders/demo";

const amountReview: AmountReview = {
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

const ficha: Ficha = {
  status: "draft",
  confirmed: [],
  data: demoTender,
  pages: {},
  sources: {},
  amountReview,
  actions: [
    {
      key: "criteria-total:criteria.items",
      role: "procurement",
      reason: "Los criterios no suman 100.",
      action: "Corregir los criterios",
    },
  ],
};

const router = {
  back() {},
  forward() {},
  prefetch() {},
  push() {},
  refresh() {},
  replace() {},
  bfcacheId: "test",
};

function render(tender: Ficha | null, supplier = false) {
  return renderToStaticMarkup(
    createElement(
      AppRouterContext.Provider,
      { value: router },
      createElement(Workspace, {
        accountKey: "test-account",
        agent: supplier ? "Bob" : "KAI",
        id: "c1",
        limits: { maxMessageChars: 8000, maxFiles: 3, maxFileMiB: 20 },
        initial: {
          thread: {
            title: "Licitación de prueba",
            summary: "",
            messages: [],
            files: [],
            artifact: null,
            status: null,
            tender,
          },
          offer: null,
          technical: null,
        },
        supplier,
      }),
    ),
  );
}

it("puts one live count in the workspace header and removes the lists from chat and Ficha", () => {
  const markup = render(ficha);
  const header = /<header[^>]*>.*?<\/header>/.exec(markup)?.[0];

  expect(header).toMatch(
    /<button[^>]*aria-label="Abrir Acciones urgentes \(2\)"/,
  );
  expect(header).toMatch(/role="status"[^>]*>Acciones urgentes \(2\)</);
  expect(markup).not.toContain("Los criterios no suman 100.");
  expect(markup).not.toContain("Acciones pendientes");
  expect(markup).not.toMatch(/role="tab"[^>]*>[^<]*Acciones urgentes/);
});

it("keeps a buyer's bell available after clearing the last action", () => {
  const cleared = {
    ...ficha,
    actions: [],
    amountReview: { ...amountReview, confirmed: true },
  };
  expect(render(cleared)).toContain('aria-label="Abrir Acciones urgentes (0)"');
  expect(render(ficha, true)).not.toContain("Acciones urgentes");
  expect(render({ ...ficha, status: "published" })).not.toContain(
    "Acciones urgentes",
  );
  expect(render(null)).not.toContain("Acciones urgentes");
});

it("renders the steps for KAI and the separate budget consent inside the urgent tab", () => {
  const urgent = urgentActionsOf(ficha);
  if (!urgent) throw new Error("Missing action cards");

  const markup = renderToStaticMarkup(
    createElement(
      AppRouterContext.Provider,
      { value: router },
      createElement(UrgentActionsPanel, {
        cards: urgent.cards,
        review: urgent.review,
        messages: [],
        turnStatus: null,
        blocked: true,
        heading: null,
        lock: () => {},
        refresh: async () => urgent.cards,
        requestKai: async (): Promise<ActionResult> => ({
          kind: "kai",
          messageId: "message",
        }),
        maxChars: 8000,
      }),
    ),
  );

  expect(markup).toContain("Datos faltantes (1)");
  expect(markup).toContain("Decisiones pendientes");
  expect(markup).toContain("Responsable · Abastecimiento");
  expect(markup).toContain("Los criterios no suman 100.");
  expect(markup).toContain("Enviar a KAI");
  expect(markup).toMatch(/<fieldset disabled=""/);
  expect(markup).toContain("Guardar monto");
  expect(markup).toMatch(/<button[^>]*disabled=""[^>]*>Confirmar monto/);
  expect(markup).not.toContain("/chat/review");
  expect(markup).not.toContain("Publicar Licitación");
});
