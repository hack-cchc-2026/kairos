import { it, expect } from "vitest";
import { observations, closingRisk } from "../src/tenders/repurchase-controls";
import {
  convert,
  correct,
  project,
  reviewView,
  startWork,
} from "../src/tenders/repurchase";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ReviewArea, patch } from "../src/app/chat/repurchase";
const cases = [
  [
    "Este proceso se regirá por el D.S. 250 de 2004 del Ministerio de Hacienda.",
    "repealed",
  ],
  [
    "Se aplicará el artículo 55 del D.S. 661 de Hacienda para los criterios. Véase también el Decreto 250.",
    "unclear",
  ],
  [
    "Se repite el monto adjudicado anterior y se omite el análisis de costos.",
    "analysis",
  ],
  ["El pago se acordará posteriormente.", "payment"],
  ["Se aceptará exclusivamente la motoguadaña de marca X.", "brand"],
  [
    "El plazo de recepción será de 20 días corridos para este proceso de 6.000 UTM.",
    "term",
  ],
  [
    "Todo oferente deberá presentar garantía de seriedad por el 4 % del monto licitado.",
    "bid-cap",
  ],
  [
    "La garantía de cumplimiento será del 10 % del precio bruto.",
    "performance",
  ],
  [
    "Precio 60 %, experiencia 35 %. La comisión decidirá los empates.",
    "weights",
  ],
  [
    "Se asignará todo el puntaje a la experiencia, sin evaluar la oferta económica.",
    "economic",
  ],
  [
    "Se darán puntos adicionales por cumplir las obligaciones laborales mínimas.",
    "employment",
  ],
  [
    "Se aplicará una multa diaria de 1 % con un tope acumulado de 40 % del precio del contrato.",
    "fine",
  ],
] as const;
const ids = (line: string, context = line) =>
  observations(line, context).map((note) => note.id);
it.each(cases)("K2 reviews %s", (line, id) => {
  const notes = observations(line, line);
  expect(notes).toContainEqual(
    expect.objectContaining({
      id,
      article: expect.stringContaining("661"),
      role: expect.any(String),
      reason: expect.any(String),
    }),
  );
});
it("retains identified references and asks for evidence before suggesting replacements", () => {
  expect(
    ids(
      "Artículo 55 del D.S. 661 de Hacienda. Decreto alcaldicio 250 de 2025.",
    ),
  ).toEqual([]);
  expect(ids(cases[1][0])).toEqual(["unclear"]);
  expect(ids("Decreto 250 de 2025 municipal.")).toEqual([]);
  expect(observations("Decreto 250.", "")[0].proposal).toBeUndefined();
});
it("uses the current case, never the historic award, with independent thresholds", () => {
  const analysis = cases[2][0];
  const reason = (context: string) => observations(analysis, context)[0].reason;
  expect(reason("")).toContain("Falta");
  expect(reason("5.000 UTM")).toContain("no supera");
  expect(reason("5.000 UTM más un peso")).toContain("obligatorio");
  expect(reason("500 UTM, evaluación de gran complejidad")).toContain(
    "obligatorio",
  );
  expect(ids("Recepción en 20 días corridos para 5.000 UTM")).toContain("term");
  expect(ids("Recepción en 20 días corridos para 4.999 UTM")).not.toContain(
    "term",
  );
  expect(ids(cases[6][0], "6.000 UTM")).toEqual(["bid-cap", "bid-basis"]);
  expect(ids(cases[6][0], "Monto inestimable")).toEqual(["estimate"]);
  const guarantee = (amount: string) =>
    observations(cases[7][0], amount)[0].reason;
  expect(guarantee("1.000 UTM")).toContain("riesgo");
  expect(guarantee("1.001 UTM")).toContain("5 %");
});
it("checks Chilean holidays and the hour after a non-working day", () => {
  expect(closingRisk("2027-06-21", 16)).toBe(true);
  expect(closingRisk("2027-06-22", 14)).toBe(true);
  expect(closingRisk("2027-06-22", 15)).toBe(false);
  expect(closingRisk("2027-06-14", 14)).toBe(true);
  expect(closingRisk("2027-06-16", 14)).toBe(false);
  expect(closingRisk("2030-06-14", 14)).toBeUndefined();
});
it("respects other clauses, equivalent goods and independent evaluation checks", () => {
  expect(
    ids(cases[3][0], "Pago mediante transferencia en 30 días contra factura."),
  ).toEqual([]);
  expect(ids("Motoguadaña marca X o equivalente")).toEqual([]);
  expect(ids(cases[8][0].replace("35", "40"))).toEqual(["tie"]);
  expect(ids("Experiencia 100 %. Sin evaluar la oferta económica.")).toContain(
    "economic",
  );
  expect(
    ids("Precio 100 % según campo valor del Anexo inexistente."),
  ).toContain("price-source");
  expect(ids(cases[11][0].replace("40", "30"))).not.toContain("fine");
  const labor = (context: string) =>
    observations(cases[10][0], context)[0].reason;
  expect(labor("Emergencia aislada")).toContain("aislada");
  expect(labor("Prestación permanente e intensiva en personal")).toContain(
    "mejoras",
  );
  expect(labor("")).toContain("Confirma");
});

it("K2 replays only authorized corrections against the exact source and revision", () => {
  const file = {
    id: "one",
    name: "Anexo",
    pages: ["Tramo A | 200 m\nTramo B | 450 m\n" + cases[0][0]],
  };
  const state = convert(startWork(), [file, file], []);
  const patch = {
    revision: state.revision,
    answers: {},
    edits: [{ index: 1, current: "Tramo B | 460 m" }],
  };
  const today = "2026-12-19";
  for (const bad of [
    { revision: 1 },
    { answers: { visit: "2025-08-12" } },
    { edits: [{ index: 1, current: "Tramo A | 460 m" }] },
    { edits: [{ index: 7, current: "Otro" }] },
    {
      edits: [
        { index: 2, decision: { id: "unknown", status: "accepted" as const } },
      ],
    },
  ]) {
    expect(correct(state, { ...patch, ...bad }, today)).toBeUndefined();
  }
  const saved = correct(
    state,
    {
      ...patch,
      edits: [
        ...patch.edits,
        { index: 2, decision: { id: "repealed", status: "accepted" } },
      ],
    },
    today,
  );
  if (!saved) throw new Error("Expected correction");
  const again = convert(saved, [file], []);
  const draft = project({}, again);
  expect(draft.items?.map((i) => i.quantity)).toEqual([200, 460]);
  expect(draft.sources?.["items.1.quantity"].quote).toContain("450 m");
  const clause = reviewView(again, today).blocks[2];
  expect(clause.current).toContain("661");
  expect(clause.source.quote).toContain("250");
  expect(clause.notes[0].status).toBe("accepted");
});

it("K2 preserves corrections when attachments arrive in a different order and PDF text flattens rows", () => {
  const annex = {
    id: "annex",
    name: "Anexo.pdf",
    pages: ["121-4-LR25 Anexo Tramo A 200 m Tramo B 450 m"],
  };
  const other = {
    id: "bases",
    name: "Bases.pdf",
    pages: ["121-4-LR25", "Frecuencia mensual."],
  };
  const state = convert(startWork(), [annex, other], []);
  expect(project({}, state).items?.map((i) => i.quantity)).toEqual([200, 450]);
  const index = state.blocks.findIndex(
    (b) => b.current === "Frecuencia mensual.",
  );
  const updated = correct(
    state,
    {
      revision: state.revision,
      answers: {},
      edits: [{ index, current: "Frecuencia quincenal." }],
    },
    "2026-12-19",
  );
  if (!updated) throw new Error("Expected update");
  const again = convert(updated, [other, annex], []);
  expect(again.blocks.find((b) => b.source.page === 2)?.current).toBe(
    "Frecuencia quincenal.",
  );
});

it("K2 keeps legal decisions distinct from changed text and rejects duplicate decisions", () => {
  const state = convert(
    startWork(),
    [{ id: "one", name: "Bases", pages: [cases[0][0]] }],
    [],
  );
  const decision = {
    index: 0,
    decision: { id: "repealed", status: "rejected" as const },
  };
  const saved = correct(
    state,
    { revision: state.revision, answers: {}, edits: [decision] },
    "2026-12-19",
  );
  if (!saved) throw new Error("Expected review");
  expect(saved.blocks[0].current).toBe(cases[0][0]);
  expect(
    correct(
      saved,
      { revision: saved.revision, answers: {}, edits: [decision] },
      "2026-12-19",
    ),
  ).toBeUndefined();
});

it("K1 shows only intent before analysis, then serializes the answers and corrections", () => {
  const initial = reviewView(startWork(), "2026-12-19");
  const render = (review: typeof initial) =>
    renderToStaticMarkup(
      createElement(ReviewArea, {
        id: "test",
        ficha: {
          status: "draft",
          data: {},
          pages: {},
          sources: {},
          confirmed: [],
          review,
        },
        refresh: async () => {},
        lock: () => {},
      }),
    );
  expect(render(initial)).not.toContain("Visita a terreno");
  const previous = {
    requirement: {
      objective: "Proteger el cauce",
      scope: "Tramo A",
      exclusions: [],
    },
    sources: {
      "requirement.objective": {
        attachmentId: "a",
        page: 1,
        quote: "Proteger el cauce",
      },
    },
  };
  const inherited = reviewView(startWork(), "2026-12-19", previous);
  expect(render(inherited)).toContain("Objetivo anterior · Proteger el cauce");
  expect(render(inherited)).toContain("Nuevo objetivo (opcional)");
  expect(patch(new FormData(), inherited, []).answers).toEqual({});
  const reviewed = reviewView(
    convert(
      { ...startWork(), asked: true },
      [
        {
          id: "a",
          name: "Bases.pdf",
          pages: [cases[0][0] + "\nTramo B 450 m"],
        },
      ],
      [],
    ),
    "2026-12-19",
  );
  const markup = render(reviewed);
  expect(markup).toContain("Rechazar propuesta");
  expect(markup).not.toContain("<textarea");
  expect(markup).toContain(
    '<input type="hidden" name="line-0" value="' + cases[0][0] + '"/>',
  );
  expect(markup).toContain('aria-label="Editar Texto del borrador · pág. 1"');
  const form = new FormData();
  form.set("line-0", cases[0][0]);
  form.set("line-1", "460");
  form.set("removal", "Excluir");
  form.set("scope", "Tramo B");
  form.set("budget", "500000000");
  const changes = patch(form, reviewed, []);
  expect(changes.answers).toEqual({
    removal: "Excluir",
    scope: "Tramo B",
    budget: 500000000,
  });
  expect(changes.edits).toEqual([{ index: 1, current: "Tramo B | 460 m" }]);
});

it("carries over only a sourced objective and never overwrites the buyer's answer", () => {
  const requirement = {
    objective: "Limpieza preventiva",
    scope: "Tramo B",
    exclusions: [],
  };
  const key = "requirement.objective";
  const source = { attachmentId: "a", page: 1, quote: requirement.objective };
  const prior = { requirement, sources: { [key]: source } };
  const state = startWork();
  expect(project({ requirement }, state).requirement?.objective).toHaveProperty(
    "pending",
  );
  const reused = project(prior, state);
  expect(reused.requirement).toMatchObject({
    objective: requirement.objective,
  });
  expect(reused.sources?.[key]).toEqual(source);
  const changed = project(prior, {
    ...state,
    answers: { objective: "Ampliar limpieza" },
  });
  expect(changed.requirement?.objective).toBe("Ampliar limpieza");
  expect(changed.sources?.[key]).toBeUndefined();
});

it("K1 counts only unresolved answers after analysis", () => {
  const base = {
    ...startWork(),
    asked: true,
    answers: { objective: "Preventiva", scope: "Tramos A y B" },
  };
  const read = (a: typeof base) => reviewView(a, "2026-12-19").interview;
  expect(read(base).closed).toBe(false);
  const resolved = {
    ...base,
    answers: { ...base.answers, removal: "Incluir" as const },
  };
  expect(read(resolved).closed).toBe(true);
  expect(read({ ...resolved, asked: false }).closed).toBe(false);
  expect(project({}, resolved).requirement?.scope).toContain(
    "Retiro extraordinario",
  );
});
it("K2 checks the actual closing time in the source and keeps both 3% and 30% boundaries inclusive", () => {
  expect(ids("Cierre el 22 de junio de 2027 a las 14:59")).toContain("closing");
  expect(ids("Cierre el 22 de junio de 2027 a las 15:00")).not.toContain(
    "closing",
  );
  expect(
    ids("Garantía de seriedad por el 3 % por interés público, 6.000 UTM"),
  ).toEqual([]);
  expect(ids("Multa diaria 40 %, con tope acumulado de 30 %")).toEqual([]);
});

it("lets the analyst reopen a resolved answer and never overwrites a correction on acceptance", () => {
  const file = { id: "a", name: "Bases", pages: [cases[0][0]] };
  const state = convert(
    {
      ...startWork(),
      asked: true,
      answers: {
        objective: "Preventiva",
        scope: "Tramo A",
        removal: "Incluir",
      },
    },
    [file],
    [],
  );
  const view = reviewView(state, "2026-12-19");
  const form = new FormData();
  form.set("line-0", "Mi redacción");
  form.set("objective", "Preventiva");
  form.set("scope", "Tramo A");
  form.set("removal", "");
  const corrected = correct(state, patch(form, view, []), "2026-12-19");
  if (!corrected) throw new Error("Expected correction");
  expect(reviewView(corrected, "2026-12-19").interview.closed).toBe(false);
  expect(
    correct(
      corrected,
      {
        revision: corrected.revision,
        answers: {},
        edits: [{ index: 0, decision: { id: "repealed", status: "accepted" } }],
      },
      "2026-12-19",
    ),
  ).toBeUndefined();
});
