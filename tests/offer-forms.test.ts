import { OfferPanel } from "../src/app/chat/offer";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EconomicForm, TechnicalForm } from "../src/app/chat/offer-forms";
import { economicFrom } from "../src/app/chat/offer-values";
import { clp } from "../src/offers/company";
import type { OfferDocument } from "../src/offers/schema";
import type { OfferView } from "../src/server/offer-thread";
import { demoTender } from "../src/tenders/demo";
import { publicTender } from "../src/tenders/rules";
import { sendable } from "./workspace-fixture";
import { amountTender } from "./amount-annexes";

const tender = { id: "t1", ...publicTender(amountTender) };
const today = "2026-12-19";
const confirmIt = {
  pending: { role: "bidder" as const, reason: "Confirmalo." },
};
// p1 publishes 85.000 m2. Each Insumo covers one branch of its APU field:
// priced with a load, priced for another kind, and pending.
const data: OfferDocument = {
  apu: {
    p1: {
      supplies: [
        {
          id: "s1",
          kind: "labor",
          description: "Jornal",
          unit: "día",
          yield: 0.01,
        },
        {
          id: "s2",
          kind: "equipment",
          description: "Camión tolva",
          unit: "viaje",
          yield: 0.002,
          load: { amount: 10, unit: "m³" },
        },
        {
          id: "s3",
          kind: "material",
          description: "Saco de cemento",
          unit: "saco",
          yield: 0.5,
        },
      ],
    },
  },
  economic: {
    p1: {
      unitPrice: confirmIt,
      prices: {
        s1: {
          kind: "labor",
          unit: "día",
          amount: 40000,
          source: { kind: "user", correctedOn: "2026-12-01" },
        },
        // Priced as a material, so it no longer fits the equipment Insumo.
        s2: {
          kind: "material",
          unit: "viaje",
          amount: 90000,
          source: { kind: "user", correctedOn: "2026-12-01" },
        },
        s3: confirmIt,
      },
      overheadPct: 15,
      profitPct: 10,
    },
  },
};
const offer: OfferView = {
  id: "o1",
  status: "draft",
  revision: 7,
  submittedAt: null,
  tender,
  data,
  recommendation: null,
  issues: [],
  history: [],
};

const markup = renderToStaticMarkup(
  createElement(EconomicForm, {
    offer,
    conversationId: "c1",
    saved: () => {},
    dirty: () => {},
  }),
);
const descriptions = [
  ...markup.matchAll(/data-slot="field-description"[^>]*>(.*?)<\/p>/g),
].map(([, html]) => html.replace(/<!-- -->/g, ""));
// What the browser's FormData holds when the person submits without edits.
const fields = new Map(
  [...markup.matchAll(/<input[^>]*>/g)].flatMap(([input]) => {
    const name = input.match(/name="([^"]+)"/)?.[1];
    return name ? [[name, input.match(/value="([^"]*)"/)?.[1] ?? ""]] : [];
  }),
);

describe("the APU fields of a Partida", () => {
  it("does not suggest confirming a price before the APU has a proposal", () => {
    expect(markup).not.toContain("Precio por confirmar");
    expect(markup.match(/Sin precio unitario/g)).toHaveLength(
      tender.items.length,
    );
  });

  it("distinguishes a calculated price from a confirmed price", () => {
    if (!data.apu || !data.economic) throw new Error("Missing price fixture");
    const structure = { supplies: [data.apu.p1.supplies[0]] };
    const line = data.economic.p1;
    const priced = {
      apu: { p1: structure, p2: structure },
      economic: { p1: line, p2: { ...line, unitPrice: 0 } },
    };
    const view = renderToStaticMarkup(
      createElement(EconomicForm, {
        offer: { ...offer, data: priced },
        conversationId: "c1",
        saved: () => {},
        dirty: () => {},
      }),
    );
    expect(view.match(/Precio por confirmar/g)).toHaveLength(1);
    expect(view.match(/Precio confirmado/g)).toHaveLength(1);
  });

  it("show the price of an Insumo only while it fits its kind and unit", () => {
    expect(
      ["s1", "s2", "s3"].map((supply) => fields.get(`supply.p1.${supply}`)),
    ).toEqual(["40000", "", ""]);
    expect(fields.get("overhead.p1")).toBe("15");
    expect(fields.get("profit.p1")).toBe("10");
    expect(
      [...fields.keys()].some((name) => name.startsWith("supply.p2")),
    ).toBe(false);
  });

  it("forecast the consumption, the load and the direct cost only when priced", () => {
    expect(descriptions.slice(0, 3)).toEqual([
      `Consumo previsto: 850 día · ${clp(34_000_000)} de costo directo para la cantidad publicada. Precio indicado por la empresa el 2026-12-01`,
      "Consumo previsto: 170 viaje · 1.700 m³ para la cantidad publicada. Sin precio: Finanzas todavía no lo valoriza.",
      "Consumo previsto: 42.500 saco para la cantidad publicada. Pendiente: Confirmalo.",
    ]);
  });

  it("keep the shown prices and take the one the person types on submit", () => {
    const read = (name: string) =>
      name === "supply.p1.s3" ? "3500" : (fields.get(name) ?? "");

    expect(economicFrom(tender, data, read, today).p1?.prices).toEqual({
      s1: data.economic?.p1?.prices?.s1,
      s2: data.economic?.p1?.prices?.s2,
      s3: {
        kind: "material",
        unit: "saco",
        amount: 3500,
        source: { kind: "user", correctedOn: today },
      },
    });
  });
});

it("labels each report and makes only current admissibility findings actionable", () => {
  const finding = {
    id: "a",
    description: "Falta declaración",
    evidence: [{ path: "tender.requisites.0", quote: "Declaración jurada" }],
  };
  const data = {
    buyerReview: {
      revision: 5,
      findings: [{ ...finding, severity: "admissibility" as const }],
    },
    bidderReview: {
      revision: 6,
      findings: [
        { ...finding, description: "Costo", severity: "warning" as const },
      ],
    },
  };
  const render = (issues: OfferView["issues"]) =>
    renderToStaticMarkup(
      createElement(OfferPanel, {
        offer: { ...offer, data, issues },
        conversationId: "c1",
        lock: () => {},
        saved: () => {},
        busy: false,
        requestReview: () => {},
      }),
    );
  const current = render([
    { path: "buyerReview.a", message: "Reconoce el Hallazgo" },
  ]);
  expect(
    render([
      { path: "buyerReview.a", message: "Reconoce" },
      { path: "bidderReview", message: "Está vencida" },
    ]),
  ).toContain("Está vencida");
  expect(current).toContain("Pedir ambas revisiones");
  expect(current).toContain("Declaración jurada");
  expect(current).toContain("Advertencia");
  expect(current.match(/type="checkbox"/g)).toHaveLength(1);
  expect(
    render([{ path: "buyerReview", message: "Está vencida" }]),
  ).not.toContain('type="checkbox"');
});

describe("the technical offer", () => {
  const method = "Primero la quebrada A.\nLuego la quebrada B.";
  const render = (status: OfferView["status"]) =>
    renderToStaticMarkup(
      createElement(TechnicalForm, {
        offer: {
          ...offer,
          status,
          tender: { id: "t2", ...publicTender(demoTender) },
          data: { technical: { metodologia: method, seguridad: confirmIt } },
        },
        conversationId: "c1",
        saved: () => {},
        dirty: () => {},
      }),
    );

  it("writes each section in Univer Docs and submits its paragraphs", () => {
    const markup = render("draft");

    expect(markup).not.toContain("<textarea");
    expect(markup).toContain(
      '<input type="hidden" name="metodologia" value="' + method + '"/>',
    );
    expect(markup).toContain(
      '<input type="hidden" name="seguridad" value=""/>',
    );
    expect(markup).toContain("Pendiente: Confirmalo.");
    expect(markup).toMatch(
      /for="technical-metodologia"[\s\S]*id="technical-metodologia"[^>]*aria-label="Editar Metodología de limpieza por quebrada"/,
    );
  });

  it("only shows the sections of a submitted Oferta", () => {
    const markup = render("submitted");

    expect(markup).toContain(">" + method + "</p>");
    expect(markup).not.toContain(">Editar<");
  });
});

it("shows Chilean closing time while preserving pending dates and other citations", () => {
  const render = (quote: string) => {
    const legalViability = {
      verdict: "viable-with-pending" as const,
      reason: "Verifica la vigencia de los documentos.",
      citations: [
        {
          status: "pending" as const,
          tender: { path: "schedule.closing", quote },
          company: null,
        },
        {
          status: "met" as const,
          tender: { path: "requisites.r1", quote: "2026-07-01T03:30:00.000Z" },
          company: { path: "legalDocuments.f30", quote: "F30" },
        },
      ],
    };
    return renderToStaticMarkup(
      createElement(OfferPanel, {
        offer: { ...offer, data: { legalViability } },
        conversationId: "c1",
        lock: () => {},
        saved: () => {},
        busy: false,
        requestReview: () => {},
      }),
    );
  };
  const winter = render("2026-07-01T03:30:00.000Z");
  expect(winter).toContain("30 jun 2026 · 23:30");
  expect(winter.match(/2026-07-01T03:30:00.000Z/g)).toHaveLength(1);
  expect(render("2026-12-21T19:00:00.000Z")).toContain("21 dic 2026 · 16:00");
  expect(render("Pendiente: falta el cierre.")).toContain(
    "Pendiente: falta el cierre.",
  );
});

it("prompts for the next review action only when the saved offer needs it", () => {
  const report = { revision: 7, findings: [] };
  const ready = sendable();
  const render = (
    saved: OfferDocument,
    issues: OfferView["issues"] = [],
    busy = false,
  ) =>
    renderToStaticMarkup(
      createElement(OfferPanel, {
        offer: { ...offer, data: saved, issues },
        conversationId: "c1",
        lock: () => {},
        saved: () => {},
        busy,
        requestReview: () => {},
      }),
    );
  expect(render({})).toContain(
    "Completa las tres áreas y confirma los precios",
  );
  expect(render(ready)).toContain("Ya puedes pedir ambas revisiones.");
  expect(render(ready, [], true)).not.toContain(
    "Ya puedes pedir ambas revisiones.",
  );
  const reviewed = { ...ready, buyerReview: report, bidderReview: report };
  const current = render(reviewed, [
    { path: "buyerReview.f1", message: "Reconoce el hallazgo." },
  ]);
  expect(current).toContain("Las dos revisiones están vigentes");
  expect(current).not.toContain("Completa las tres");
  expect(current).toContain("Reconoce cada Hallazgo");
  const stale = render(reviewed, [
    { path: "buyerReview", message: "Está vencida." },
  ]);
  expect(stale).not.toContain("Las dos revisiones están vigentes");
  expect(stale).toContain("Ya puedes pedir ambas revisiones.");
});
