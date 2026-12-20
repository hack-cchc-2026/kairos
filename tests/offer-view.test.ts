import { describe, expect, it } from "vitest";
import { demoCompany } from "../src/offers/demo-company";
import { fillAnnexes } from "../src/offers/fill";
import {
  annexesView,
  blockersOf,
  placeNamer,
  technicalView,
} from "../src/offers/view";
import { findPending, publicTender } from "../src/tenders/rules";
import { bobPlan } from "../src/workspace/bob";
import { amountTender } from "./amount-annexes";

const tender = publicTender(amountTender);
const pending = { pending: { role: "bidder" as const, reason: "Falta." } };

describe("the Anexos as the buyer and the person read them", () => {
  it("follow the published order and labels, whatever the stored order", () => {
    const view = annexesView(tender, {
      "anexo-3": { "acepta-bases": true, "monto-total": pending },
      "anexo-1": { telefono: "+56 2 0000 0000", rut: "76.000.000-0" },
    });

    expect(view.map((annex) => [annex.id, annex.title])).toEqual(
      tender.annexes.map((annex) => [annex.id, annex.title]),
    );
    expect(
      view[0].fields.map((field) => [
        field.id,
        field.label,
        "value" in field && field.value,
      ]),
    ).toEqual([
      ["razon-social", "Razón social", undefined],
      ["rut", "RUT", "76.000.000-0"],
      ["representante", "Representante legal", undefined],
      ["telefono", "Teléfono", "+56 2 0000 0000"],
    ]);
    expect(view[2].fields.map((field) => field.id)).toEqual([
      "monto-total",
      "plazo-dias",
      "acepta-bases",
    ]);
  });

  it("follow the published column order in every table row", () => {
    const [, experience] = annexesView(tender, {
      "anexo-2": {
        obras: [
          {
            termino: "2025-11-30",
            monto: 145000000,
            obra: "Limpieza",
            mandante: "Municipalidad",
          },
        ],
      },
    });

    const [works] = experience.fields;

    expect(works.type === "table" && works.rows).toEqual([
      [
        { id: "mandante", label: "Mandante", value: "Municipalidad" },
        { id: "obra", label: "Servicio", value: "Limpieza" },
        { id: "monto", label: "Monto", value: 145000000 },
        { id: "termino", label: "Fecha de término", value: "2025-11-30" },
      ],
    ]);
  });
});

describe("a table of an Anexo", () => {
  it("shows a Pendiente with its reason when it holds no rows yet", () => {
    const [, experience] = annexesView(tender, {
      "anexo-2": { obras: pending },
    });

    expect(experience.fields[0]).toMatchObject({ rows: [], value: pending });
  });
});

describe("the technical offer as the buyer and the person read it", () => {
  it("names the Criterio each section answers, with its weight", () => {
    const view = technicalView(tender, { metodologia: "Por quebrada." });

    expect(
      view.map((section) => [section.id, section.criterion, section.value]),
    ).toEqual([
      [
        "metodologia",
        { id: "c-technical", name: "Propuesta técnica", weight: 15 },
        "Por quebrada.",
      ],
      [
        "seguridad",
        { id: "c-technical", name: "Propuesta técnica", weight: 15 },
        undefined,
      ],
    ]);
  });

  it("says so when a section points to a Criterio the tender does not publish", () => {
    const [section] = technicalView(
      {
        ...tender,
        technicalOffer: [
          { id: "plan", title: "Plan", criterionId: "c-missing" },
        ],
      },
      {},
    );

    expect(section.criterion).toBeNull();
  });
});

describe("what blocks sending, as the person reads it", () => {
  it("keeps the same place in the form and blocker for a supplier note", () => {
    const annexes = { "anexo-2": { obras: [{ monto: pending }] } };
    const issues = findPending({ annexes });
    const [block] = blockersOf(tender, { annexes }, issues);
    const place = placeNamer(tender);

    expect(block.reason).toBe(pending.pending.reason);
    expect(place(issues[0].path)).toBe(block.place);
    expect(place("unpublished.path")).toBe("unpublished.path");
  });

  it("names the missing adversarial reviews as places of the Oferta", () => {
    expect(
      blockersOf(tender, {}, [
        { path: "buyerReview", message: "Falta." },
        { path: "bidderReview", message: "Falta." },
      ]),
    ).toEqual([
      {
        place: "Revisión adversarial del comité evaluador",
        kind: "missing",
        reason: null,
      },
      {
        place: "Revisión adversarial de la empresa",
        kind: "missing",
        reason: null,
      },
    ]);
  });

  it("leaves out a missing part when a more precise place inside it is listed", () => {
    expect(
      blockersOf(tender, {}, [
        { path: "economic", message: "Falta economic." },
        { path: "economic.p1", message: "Falta el precio." },
        { path: "technical", message: "Falta technical." },
      ]).map((blocker) => blocker.place),
    ).toEqual([
      "Oferta económica · " + tender.items[0].description,
      "Oferta técnica",
    ]);
  });

  it("names each place by its published title and label, with the reason of a Pendiente", () => {
    const data = {
      annexes: {
        "anexo-1": {
          rut: { pending: { role: "bidder" as const, reason: "Sin RUT." } },
        },
      },
    };

    expect(
      blockersOf(tender, data, [
        { path: "annexes.anexo-1.rut", message: "Dato pendiente: bidder." },
        { path: "annexes.anexo-2.obras.0.monto", message: "Falta Monto." },
        { path: "technical.seguridad", message: "Falta Plan." },
        { path: "economic", message: "Falta economic." },
        { path: "annexes.anexo-9", message: "Falta algo." },
      ]),
    ).toEqual([
      {
        place: "Anexo «Identificación del oferente» · RUT",
        kind: "pending",
        reason: "Sin RUT.",
      },
      {
        place:
          "Anexo «Experiencia y maquinaria del oferente» · Servicios similares · fila 1 · Monto",
        kind: "missing",
        reason: null,
      },
      {
        place: "Oferta técnica · Plan de seguridad y prevención de riesgos",
        kind: "missing",
        reason: null,
      },
      { place: "Oferta económica", kind: "missing", reason: null },
      { place: "Anexos", kind: "missing", reason: null },
    ]);
  });

  it("explains why a filled value blocks sending, and names a missing APU", () => {
    const data = { annexes: { "anexo-3": { "monto-total": 5 } } };

    expect(
      blockersOf(tender, data, [
        {
          path: "annexes.anexo-3.monto-total",
          message: "No coincide con el total de la oferta económica: CLP 9.",
        },
        { path: "apu.p1", message: "Falta el APU de esta Partida." },
      ]),
    ).toEqual([
      {
        place: "Anexo «Oferta económica» · Monto total neto",
        kind: "invalid",
        reason: "No coincide con el total de la oferta económica: CLP 9.",
      },
      {
        place: "Oferta económica · " + tender.items[0].description + " · APU",
        kind: "missing",
        reason: null,
      },
    ]);
  });
});

it("names missing company data in fields and blockers without rewriting the saved reason", () => {
  const reason = "La Ficha de empresa no tiene identity.rut.";
  const annexes = {
    "anexo-1": { rut: { pending: { ...pending.pending, reason } } },
    "anexo-2": {
      obras: {
        pending: {
          ...pending.pending,
          reason: "La Ficha de empresa no tiene experience.",
        },
      },
    },
  };
  const [identity, experience] = annexesView(tender, annexes);
  const label = "Falta el RUT en la Ficha de empresa.";
  expect(
    identity.fields.find((field) => field.id === "rut")?.value,
  ).toMatchObject({
    pending: { reason: label },
  });
  expect(experience.fields[0].value).toMatchObject({
    pending: {
      reason: "Faltan antecedentes de experiencia en la Ficha de empresa.",
    },
  });
  const [block] = blockersOf(tender, { annexes }, [
    { path: "annexes.anexo-1.rut", message: reason },
  ]);
  expect(block.reason).toBe(label);
  expect(annexes["anexo-1"].rut.pending.reason).toBe(reason);
});

it.each([
  ["machinery.m1.hours", "maquinaria"],
  ["machinery.m1.año", "maquinaria"],
  ["experience.servicio-17.finishedOn", "experiencia"],
  ["legalDocuments.doc-1.expiresOn", "documentos legales"],
])(
  "explains the missing row value %s without exposing its storage path",
  (path, section) => {
    const reason = "La Ficha de empresa no tiene " + path + ".";
    const value = { pending: { ...pending.pending, reason } };
    const annexes = { "anexo-2": { obras: [{ monto: value }] } };
    const [, experience] = annexesView(tender, annexes);
    const table = experience.fields[0];
    const [block] = blockersOf(tender, { annexes }, [
      { path: "annexes.anexo-2.obras.0.monto", message: reason },
    ]);
    const label = "Falta este dato de " + section + " en la Ficha de empresa.";
    expect(table.type === "table" && table.rows[0][2].value).toMatchObject({
      pending: { role: "bidder", reason: label },
    });
    expect(block.reason).toBe(label);
    expect(block.place).toContain("fila 1 · Monto");
    expect(value.pending.reason).toBe(reason);
  },
);

it.each([
  "hours. Ver anexo.",
  "año, lo confirmaré mañana.",
  "año (ver padrón adjunto).",
  "año por confirmar.",
])("keeps the supplier's explanation in a field or blocker: %s", (detail) => {
  const reason = "La Ficha de empresa no tiene machinery.m1." + detail;
  const value = { pending: { ...pending.pending, reason } };
  const [, experience] = annexesView(tender, {
    "anexo-2": { obras: [{ monto: value }] },
  });
  const table = experience.fields[0];
  expect(table.type === "table" && table.rows[0][2].value).toEqual(value);
  const [block] = blockersOf(
    tender,
    { annexes: { "anexo-2": { obras: [{ monto: value }] } } },
    [{ path: "annexes.anexo-2.obras.0.monto", message: reason }],
  );
  expect(block.reason).toBe(reason);
});

it("keeps a supplier's row reference in a pending scalar field", () => {
  const reason = "La Ficha de empresa no tiene machinery.m1.hours.";
  const value = { pending: { ...pending.pending, reason } };
  const annexes = { "anexo-1": { telefono: value } };
  const [identity] = annexesView(tender, annexes);
  const [block] = blockersOf(tender, { annexes }, findPending({ annexes }));

  expect(
    identity.fields.find((field) => field.id === "telefono")?.value,
  ).toEqual(value);
  expect(block.reason).toBe(reason);
});

const missingMachinery =
  "Falta este dato de maquinaria en la Ficha de empresa.";
const yearLabel = "Año · fabricación del equipo";

it.each([
  ["Año de fabricación", "año de fabricación", missingMachinery],
  ["N.º de serie", "N.º de serie", missingMachinery],
  ["Modelo\n(año)", "modelo\n(año)", missingMachinery],
  [yearLabel, yearLabel, missingMachinery],
  [
    yearLabel,
    "fabricación del equipo",
    "La Ficha de empresa no tiene machinery.m1.fabricación del equipo.",
  ],
  [
    "N.º de serie",
    "N.º de serie. Ver anexo",
    "La Ficha de empresa no tiene machinery.m1.N.º de serie. Ver anexo.",
  ],
])(
  "checks the full column label %s against %s in the cell, blocker and plan",
  (label, key, expected) => {
    const published = { id: "t1", ...structuredClone(tender) };
    const equipment = published.annexes[1].fields[1];
    if (equipment.type !== "table") throw new Error("Missing machinery table");
    equipment.columns.push({ id: "dato", label, type: "text", required: true });

    const { annexes } = fillAnnexes({
      tender: published,
      company: demoCompany,
      current: {},
      fills: [
        {
          from: "ficha-rows",
          annexId: "anexo-2",
          fieldId: "maquinaria",
          list: "machinery",
          ids: ["m1"],
          columns: { dato: key },
        },
      ],
    });
    const data = { annexes };
    const issues = findPending(data);
    const table = annexesView(published, annexes)[1].fields[1];
    const [block] = blockersOf(published, data, issues);
    const plan = bobPlan({
      tender: published,
      status: "draft",
      recommendation: null,
      data,
      issues,
    });

    expect(table.type === "table" && table.rows[0].at(-1)?.value).toEqual({
      pending: { role: "bidder", reason: expected },
    });
    expect(block.place).toContain("fila 1 · " + label);
    expect(block.reason).toBe(expected);
    expect(plan.find((step) => step.id === "annexes")?.reason).toBe(
      "Pendiente en " + block.place + ": " + expected,
    );
    const reason = "La Ficha de empresa no tiene machinery.m1." + key + ".";
    expect(annexes["anexo-2"].maquinaria).toEqual([
      { dato: { pending: { role: "bidder", reason } } },
    ]);
  },
);
