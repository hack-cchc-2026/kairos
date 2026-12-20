import { describe, expect, it } from "vitest";
import { demoTender } from "../src/tenders/demo";
import { publicTender, Rejected } from "../src/tenders/rules";
import {
  applyOfferWrite,
  checkSubmit,
  sendIssues,
  submitIssues,
} from "../src/offers/rules";
import {
  offerWrite,
  type OfferDocument,
  type OfferWrite,
} from "../src/offers/schema";
import { priced, structures } from "./complete-offer";

const tender = publicTender(demoTender);

const draft = { status: "draft" as const, data: {} };

const rejection = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    if (error instanceof Rejected) return error;
  }

  throw new Error("Expected a Rejected error.");
};

const annexes = (value: Extract<OfferWrite, { part: "annexes" }>["value"]) =>
  applyOfferWrite(draft, tender, "legal-analyst", { part: "annexes", value });

const issuePaths = (run: () => unknown) =>
  rejection(run).issues.map((issue) => issue.path);

const complete: OfferDocument = {
  annexes: {
    "anexo-1": {
      "razon-social": "Constructora Ejemplo SpA",
      rut: "76.000.000-0",
      representante: "Persona de ejemplo",
    },
    "anexo-2": {
      obras: [
        {
          mandante: "Municipalidad de ejemplo",
          obra: "Limpieza de cauces",
          termino: "2025-11-30",
        },
      ],
      maquinaria: [{ equipo: "Camión tolva 10 m3", cantidad: 2, propia: true }],
    },
    "anexo-3": {
      "plazo-dias": 240,
      "acepta-bases": true,
    },
  },
  technical: {
    metodologia: "Faenas por quebrada.",
    seguridad: "Prevención de riesgos en taludes.",
  },
  apu: structures(tender),
  economic: {
    p1: priced(1500),
    p2: priced(15000),
    p3: priced(1200),
    p4: priced(17500),
  },
};

describe("an offer against the published format", () => {
  it("accepts a valid partial fill", () => {
    const next = annexes({
      "anexo-1": { "razon-social": "Constructora Ejemplo SpA" },
    });

    expect(next.annexes).toEqual({
      "anexo-1": { "razon-social": "Constructora Ejemplo SpA" },
    });
  });

  it("rejects an added field naming it", () => {
    const error = rejection(() =>
      annexes({ "anexo-1": { "razon-social": "X", giro: "Construcción" } }),
    );

    expect(error.status).toBe(422);
    expect(error.issues).toEqual([
      {
        path: "annexes.anexo-1.giro",
        message: "El campo giro no existe en el formato publicado.",
      },
    ]);
  });

  it("rejects a renamed field naming it", () => {
    expect(
      issuePaths(() => annexes({ "anexo-1": { "nombre-legal": "X" } })),
    ).toEqual(["annexes.anexo-1.nombre-legal"]);
  });

  it("rejects a renamed table column naming it", () => {
    expect(
      issuePaths(() => annexes({ "anexo-2": { obras: [{ cliente: "X" }] } })),
    ).toEqual(["annexes.anexo-2.obras.0.cliente"]);
  });

  it("rejects a value of the wrong type at its path", () => {
    expect(
      issuePaths(() => annexes({ "anexo-3": { "plazo-dias": "mucho" } })),
    ).toEqual(["annexes.anexo-3.plazo-dias"]);
  });

  it("rejects a Partida the tender does not have", () => {
    expect(
      issuePaths(() =>
        applyOfferWrite(draft, tender, "financial-analyst", {
          part: "economic",
          value: { p1: { unitPrice: 1000 }, p9: { unitPrice: 1000 } },
        }),
      ),
    ).toEqual(["economic.p9"]);
  });

  it("stores each area of the Viabilidad from its own analyst, and the doubts", () => {
    const area = {
      verdict: "viable" as const,
      reason: "Cumple.",
      citations: [
        {
          status: "met" as const,
          tender: { path: "requisites.r2", quote: "Tres servicios." },
          company: { path: "experience.e1", quote: "Limpieza de cauces." },
        },
      ],
    };
    const legal = applyOfferWrite(draft, tender, "legal-analyst", {
      part: "legalViability",
      value: area,
    });
    const economic = applyOfferWrite(
      { status: "draft", data: legal },
      tender,
      "financial-analyst",
      { part: "economicViability", value: area },
    );
    const doubts = applyOfferWrite(draft, tender, "legal-analyst", {
      part: "doubts",
      value: ["¿Plazo?"],
    });

    expect(economic).toEqual({ legalViability: area, economicViability: area });
    expect(doubts.doubts).toEqual(["¿Plazo?"]);
  });

  it.each([
    ["legal-analyst", "economicViability"],
    ["technical-analyst", "legalViability"],
    ["financial-analyst", "technicalViability"],
    ["bob", "legalViability"],
    ["user", "technicalViability"],
  ] as const)("refuses %s writing %s", (writer, part) => {
    const area = {
      verdict: "viable" as const,
      reason: "Cumple.",
      citations: [
        {
          status: "met" as const,
          tender: { path: "budget.available", quote: "CLP 1" },
          company: null,
        },
      ],
    };

    expect(
      rejection(() =>
        applyOfferWrite(draft, tender, writer, { part, value: area }),
      ).status,
    ).toBe(403);
  });

  it("lets only Técnica and the person write an APU's structure, and only Finanzas and the person its prices", () => {
    const structure = { part: "apu" as const, value: structures(tender) };
    const prices = {
      part: "economic" as const,
      value: { p1: priced(1000) },
    };

    expect(
      applyOfferWrite(draft, tender, "technical-analyst", structure).apu,
    ).toEqual(structures(tender));
    expect(
      applyOfferWrite(draft, tender, "financial-analyst", prices).economic,
    ).toEqual({ p1: priced(1000) });
    expect(applyOfferWrite(draft, tender, "user", structure).apu).toBeDefined();
    expect(
      rejection(() =>
        applyOfferWrite(draft, tender, "financial-analyst", structure),
      ).status,
    ).toBe(403);
    expect(
      rejection(() =>
        applyOfferWrite(draft, tender, "technical-analyst", prices),
      ).status,
    ).toBe(403);
    expect(
      rejection(() => applyOfferWrite(draft, tender, "legal-analyst", prices))
        .status,
    ).toBe(403);
  });

  it("refuses an APU for a Partida the tender does not publish, or two Insumos with one id", () => {
    const supply = structures(tender).p1.supplies[0];

    expect(
      issuePaths(() =>
        applyOfferWrite(draft, tender, "technical-analyst", {
          part: "apu",
          value: { p9: { supplies: [supply] } },
        }),
      ),
    ).toEqual(["apu.p9"]);
    expect(
      issuePaths(() =>
        applyOfferWrite(draft, tender, "technical-analyst", {
          part: "apu",
          value: { p1: { supplies: [supply, supply] } },
        }),
      ),
    ).toEqual(["apu.p1.supplies.1.id"]);
  });

  it("rejects a writer outside its parts", () => {
    expect(
      rejection(() =>
        applyOfferWrite(draft, tender, "legal-analyst", {
          part: "economic",
          value: { p1: { unitPrice: 1000 } },
        }),
      ).status,
    ).toBe(403);
  });

  it("refuses edits once submitted", () => {
    const error = rejection(() =>
      applyOfferWrite({ status: "submitted", data: complete }, tender, "user", {
        part: "doubts",
        value: ["¿Se aceptan boletas de garantía electrónicas?"],
      }),
    );

    expect(error.status).toBe(409);
    expect(error.message).toBe("La oferta enviada no se puede editar.");
  });

  it("parses a write once at the boundary", () => {
    expect(offerWrite.safeParse({ part: "doubts", value: [" "] }).success).toBe(
      false,
    );
    expect(
      offerWrite.safeParse({
        part: "technical",
        value: { metodologia: "Plan." },
      }).success,
    ).toBe(true);
  });
});

describe("submitting an offer", () => {
  it("accepts a complete offer", () => {
    expect(submitIssues(complete, tender)).toEqual([]);
  });

  it("names every missing part, required field, section and price", () => {
    expect(submitIssues({}, tender).map((issue) => issue.path)).toEqual([
      "annexes",
      "technical",
      "economic",
      "annexes.anexo-1.razon-social",
      "annexes.anexo-1.rut",
      "annexes.anexo-1.representante",
      "annexes.anexo-2.obras",
      "annexes.anexo-2.maquinaria",
      "annexes.anexo-3.plazo-dias",
      "annexes.anexo-3.acepta-bases",
      "technical.metodologia",
      "technical.seguridad",
      "economic.p1",
      "economic.p2",
      "economic.p3",
      "economic.p4",
    ]);
  });

  it("refuses an empty required table and rows missing required columns", () => {
    const data = {
      ...complete,
      annexes: {
        ...complete.annexes,
        "anexo-2": { obras: [], maquinaria: [{ equipo: "Camión tolva" }] },
      },
    };

    expect(submitIssues(data, tender).map((issue) => issue.path)).toEqual([
      "annexes.anexo-2.obras",
      "annexes.anexo-2.maquinaria.0.cantidad",
      "annexes.anexo-2.maquinaria.0.propia",
    ]);
  });

  it("refuses a pending price at its path", () => {
    const data = {
      ...complete,
      economic: {
        ...complete.economic,
        p4: {
          ...priced(17500),
          unitPrice: {
            pending: { role: "bidder" as const, reason: "Sin confirmar." },
          },
        },
      },
    };

    expect(submitIssues(data, tender)).toEqual([
      { path: "economic.p4.unitPrice", message: "Dato pendiente: bidder." },
    ]);
  });
});

// ADR 0052: until both adversarial reviews of ADR 0033 exist, sending stays closed.
describe("sending without the two adversarial reviews", () => {
  const ready = {
    status: "draft" as const,
    data: complete,
    revision: 4,
    contentRevision: 4,
  };

  it("names both missing reviews even when the Oferta has nothing else to complete", () => {
    expect(
      sendIssues(complete, tender, ready).map((issue) => issue.path),
    ).toEqual(["buyerReview", "bidderReview"]);
  });

  it("refuses the person's send of a complete Oferta and names the reviews", () => {
    const refused = rejection(() => checkSubmit(ready, tender, "user"));

    expect(refused.status).toBe(422);
    expect(refused.issues.map((issue) => issue.path)).toEqual([
      "buyerReview",
      "bidderReview",
    ]);
  });

  it("lists the content of the Oferta before the reviews", () => {
    expect(
      sendIssues({}, tender, ready)
        .map((issue) => issue.path)
        .slice(-3),
    ).toEqual(["economic.p4", "buyerReview", "bidderReview"]);
  });

  it("still refuses a writer other than the person before the reviews", () => {
    expect(rejection(() => checkSubmit(ready, tender, "bob")).status).toBe(403);
  });
});
