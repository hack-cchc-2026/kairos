import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  answerContact,
  askContact,
  basesGuide,
  basesStart,
  draftGuide,
  openHolds,
  reviewGuide,
  type BaseTipo,
} from "@/tenders/bases-guide";

const sha = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");

// K12: the case guide, a Base Tipo check and the queries to the demo's
// single contact. Synthetic data only; the guide is a review aid.
describe("the 12 numerales of the case guide", () => {
  it("lists the 12 numerales once, in order, each with its previous section and pages", () => {
    expect(basesGuide.map((item) => item.numeral)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
    ]);
    expect(basesGuide.every((item) => item.previous.pages !== "")).toBe(true);
    expect(basesGuide[4]).toMatchObject({
      subject: "Recepción conforme y pago",
      previous: { section: "A.14", pages: "pp. 31–33" },
    });
  });

  it("marks a section with only a title as incomplete and an unmapped numeral as a gap", () => {
    const review = reviewGuide([
      {
        numeral: 5,
        kind: "section",
        clauseId: "a14",
        title: "Pagos",
        text: "Se paga a 30 días de la recepción conforme.",
      },
      {
        numeral: 12,
        kind: "section",
        clauseId: "a19",
        title: "Multas",
        text: "  ",
      },
      {
        numeral: 9,
        kind: "not-applicable",
        reason: "El monto no supera 100 UTM.",
      },
      { numeral: 11, kind: "not-applicable", reason: " " },
    ]);
    const state = (n: number) => review.find((r) => r.numeral === n)?.state;

    expect(review).toHaveLength(12);
    expect(state(5)).toBe("covered");
    expect(state(12)).toBe("title-only");
    expect(state(9)).toBe("not-applicable");
    expect(state(11)).toBe("gap");
    expect(state(1)).toBe("gap");
  });
});

describe("an applicable Base Tipo", () => {
  const pdf = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 55]);
  const catalog: BaseTipo[] = [
    { id: "bt-residuos", services: ["residuos domiciliarios"], pdf },
  ];

  it("keeps its PDF byte for byte and leaves only the Anexos to edit", () => {
    const before = sha(pdf);
    const start = basesStart("residuos domiciliarios", catalog);

    expect(start).toMatchObject({
      kind: "base-tipo",
      baseTipo: "bt-residuos",
      editable: "annexes",
    });
    expect(start.kind === "base-tipo" && sha(start.pdf)).toBe(before);
  });

  it("drafts the Bases when no Base Tipo matches the service", () => {
    expect(basesStart("limpieza de quebradas", catalog)).toEqual({
      kind: "draft",
    });
  });
});

describe("queries to the single contact of the demo", () => {
  it("asks once per omission, even when the omission is found again", () => {
    const first = askContact([], ["pago", "multas"]);
    const again = askContact(first, ["multas", "pago"]);

    expect(again).toEqual(first);
    expect(again.map((q) => q.subject)).toEqual(["pago", "multas"]);
  });

  it("closes only the answered point, and the open one holds publication", () => {
    const answered = answerContact(
      askContact([], ["pago", "multas"]),
      "pago",
      "A 30 días.",
    );

    expect(answered).toEqual([
      { subject: "pago", state: "answered", answer: "A 30 días." },
      { subject: "multas", state: "open" },
    ]);
    expect(openHolds(answered)).toEqual(["multas"]);
  });
});

describe("the guide of a Bases draft in Revisión final", () => {
  const clauses = [
    {
      id: "a1",
      title: "Recepción conforme y pago",
      text: "Se paga a 30 días de la recepción conforme.",
    },
    {
      id: "a2",
      title: "Garantía de seriedad de la oferta",
      text: "Se exige una boleta de garantía.",
    },
    {
      id: "a3",
      title: "Multas",
      text: {
        pending: { role: "legal" as const, reason: "Definir las multas." },
      },
    },
    { id: "a4", title: "Comisión evaluadora", text: "" },
    {
      id: "t1",
      title: "Multas",
      text: {
        pending: { role: "legal" as const, reason: "Definir las multas." },
      },
    },
  ];

  it("maps each clause to its numerales by title, and a pending one stays asked", () => {
    const { rows } = draftGuide(clauses);
    const state = (n: number) => rows.find((r) => r.numeral === n)?.state;

    expect(rows).toHaveLength(12);
    expect(state(5)).toBe("covered");
    expect(state(7)).toBe("covered");
    expect(state(12)).toBe("pending");
    expect(state(11)).toBe("title-only");
    expect(state(1)).toBe("gap");
  });

  it("asks the simulated contact once for each pending or empty section, even when two clauses share it", () => {
    expect(draftGuide(clauses).queries).toEqual([
      { subject: "Multas", state: "open" },
      { subject: "Comisión evaluadora", state: "open" },
    ]);
  });

  it("drops the query once the person writes the clause, and keeps the others open", () => {
    const written = clauses.map((clause) =>
      clause.id === "a4"
        ? { ...clause, text: "La designa la autoridad por resolución." }
        : clause,
    );

    expect(draftGuide(written).queries).toEqual([
      { subject: "Multas", state: "open" },
    ]);
  });
});
