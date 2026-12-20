import { describe, expect, it } from "vitest";
import { publicTender } from "../src/tenders/rules";
import { demoCompany } from "../src/offers/demo-company";
import { applyOfferWrite, submitIssues } from "../src/offers/rules";
import {
  annexFill,
  companyValue,
  fillAnnexes,
  type AnnexFill,
} from "../src/offers/fill";
import { amountTender } from "./amount-annexes";

const tender = publicTender(amountTender);

// The writer's mapping for the demo: every Anexo field from the Ficha, except
// what the Ficha cannot hold.
const fills: AnnexFill[] = [
  {
    annexId: "anexo-1",
    fieldId: "razon-social",
    from: "ficha",
    path: "identity.legalName",
  },
  { annexId: "anexo-1", fieldId: "rut", from: "ficha", path: "identity.rut" },
  {
    annexId: "anexo-1",
    fieldId: "representante",
    from: "ficha",
    path: "identity.legalRepresentative",
  },
  {
    annexId: "anexo-1",
    fieldId: "telefono",
    from: "ficha",
    path: "identity.phone",
  },
  {
    annexId: "anexo-2",
    fieldId: "obras",
    from: "ficha-rows",
    list: "experience",
    columns: {
      mandante: "client",
      obra: "service",
      monto: "amount",
      termino: "finishedOn",
    },
  },
  {
    annexId: "anexo-2",
    fieldId: "maquinaria",
    from: "ficha-rows",
    list: "machinery",
    ids: ["m1", "m2"],
    columns: { equipo: "equipment", cantidad: "quantity", propia: "owned" },
  },
  {
    annexId: "anexo-3",
    fieldId: "monto-total",
    from: "pending",
    reason: "Sale del precio que confirme la persona.",
  },
];

const fill = (overrides: Partial<Parameters<typeof fillAnnexes>[0]> = {}) =>
  fillAnnexes({
    tender,
    company: demoCompany,
    current: {},
    fills,
    ...overrides,
  });

describe("a value of the Ficha de empresa", () => {
  it("is read by path, with list items found by their id", () => {
    expect(companyValue(demoCompany, "identity.rut")).toBe("76.000.000-0");
    expect(companyValue(demoCompany, "experience.e2.amount")).toBe(98000000);
    expect(companyValue(demoCompany, "machinery.m3.owned")).toBe(false);
    expect(companyValue(demoCompany, "amountRange.max")).toBe(600000000);
  });

  it("is absent at a path that names no scalar", () => {
    for (const path of [
      "identity.email",
      "experience.e9.amount",
      "experience.e1",
      "regions",
      "identity.constructor",
      "experience.e1.toString",
    ])
      expect(companyValue(demoCompany, path)).toBeUndefined();
  });
});

describe("filling the Anexos from the Ficha de empresa", () => {
  it("fills a single field only with a fact of the company's identity, never a price or a declaration", () => {
    const single = (fieldId: string, path: string) =>
      annexFill.safeParse({ annexId: "anexo-3", fieldId, from: "ficha", path })
        .success;

    expect(single("monto-total", "amountRange.max")).toBe(false);
    expect(single("monto-total", "experience.e1.amount")).toBe(false);
    expect(single("acepta-bases", "machinery.m1.owned")).toBe(false);
    expect(single("plazo-dias", "machinery.m1.quantity")).toBe(false);
    expect(single("rut", "identity.rut")).toBe(true);
  });

  it("copies each value from the Ficha under the published ids, in the published format", () => {
    const { annexes, problems } = fill();

    expect(problems).toEqual([]);
    expect(annexes["anexo-1"]).toEqual({
      "razon-social": demoCompany.identity.legalName,
      rut: "76.000.000-0",
      representante: "Representante de ejemplo",
      telefono: "+56 2 0000 0000",
    });
    expect(annexes["anexo-2"]?.obras).toHaveLength(3);
    expect(annexes["anexo-2"]?.maquinaria).toEqual([
      { equipo: "Camión tolva 10 m3", cantidad: 3, propia: true },
      { equipo: "Retroexcavadora", cantidad: 2, propia: true },
    ]);
    expect(() =>
      applyOfferWrite({ status: "draft", data: {} }, tender, "legal-analyst", {
        part: "annexes",
        value: annexes,
      }),
    ).not.toThrow();
  });

  it("leaves a datum the Ficha lacks as a Pendiente of the bidder, which blocks sending", () => {
    const { identity, ...rest } = demoCompany;
    const { annexes } = fill({
      company: { ...rest, identity: { ...identity, rut: undefined } },
    });

    expect(annexes["anexo-1"]?.rut).toEqual({
      pending: {
        role: "bidder",
        reason: "La Ficha de empresa no tiene identity.rut.",
      },
    });
    expect(
      submitIssues({ annexes }, tender).map((issue) => issue.path),
    ).toContain("annexes.anexo-1.rut");
  });

  it("invents nothing for a field nobody fills, so sending reports it as missing", () => {
    const { annexes } = fill({ fills: [] });

    expect(annexes).toEqual({ "anexo-1": {}, "anexo-2": {}, "anexo-3": {} });
    expect(submitIssues({ annexes }, tender)).toEqual(
      expect.arrayContaining([
        { path: "annexes.anexo-1.rut", message: "Falta RUT." },
        {
          path: "annexes.anexo-2.obras",
          message: "Falta Servicios similares.",
        },
      ]),
    );
  });

  it("keeps a Pendiente nobody fills again", () => {
    const reason = "Sale del precio que confirme la persona.";
    const { annexes } = fill({
      fills: [],
      current: {
        "anexo-3": { "monto-total": { pending: { role: "bidder", reason } } },
      },
    });

    expect(annexes["anexo-3"]?.["monto-total"]).toEqual({
      pending: { role: "bidder", reason },
    });
  });

  it("keeps a value already filled and replaces a Pendiente", () => {
    const current = {
      "anexo-1": {
        rut: "99.999.999-9",
        representante: { pending: { role: "bidder" as const, reason: "x" } },
      },
      "anexo-3": { "plazo-dias": 10, "acepta-bases": true },
    };
    const { annexes } = fill({ current });

    expect(annexes["anexo-1"]?.rut).toBe("99.999.999-9");
    expect(annexes["anexo-1"]?.representante).toBe("Representante de ejemplo");
    expect(annexes["anexo-3"]).toMatchObject({
      "plazo-dias": 10,
      "acepta-bases": true,
    });
  });

  it("reports a field the tender does not publish instead of adding it", () => {
    const { annexes, problems } = fill({
      fills: [
        ...fills,
        {
          annexId: "anexo-1",
          fieldId: "giro",
          from: "ficha",
          path: "identity.rut",
        },
        {
          annexId: "anexo-9",
          fieldId: "rut",
          from: "ficha",
          path: "identity.rut",
        },
      ],
    });

    expect(problems).toEqual(["anexo-1.giro", "anexo-9.rut"]);
    expect(annexes["anexo-1"]).not.toHaveProperty("giro");
    expect(annexes).not.toHaveProperty("anexo-9");
  });

  it("leaves a table the Ficha has no rows for as a Pendiente, filled once the Ficha has them", () => {
    const { experience, ...withoutWorks } = demoCompany;
    const first = fill({ company: withoutWorks });

    expect(first.annexes["anexo-2"]?.obras).toEqual({
      pending: {
        role: "bidder",
        reason: "La Ficha de empresa no tiene experience.",
      },
    });
    expect(() =>
      applyOfferWrite({ status: "draft", data: {} }, tender, "legal-analyst", {
        part: "annexes",
        value: first.annexes,
      }),
    ).not.toThrow();
    expect(
      submitIssues({ annexes: first.annexes }, tender).map(
        (issue) => issue.path,
      ),
    ).toContain("annexes.anexo-2.obras");

    expect(
      fill({ current: first.annexes }).annexes["anexo-2"]?.obras,
    ).toHaveLength(experience?.length ?? 0);
    expect(
      fill({ current: { "anexo-2": { obras: [] } } }).annexes["anexo-2"]?.obras,
    ).toHaveLength(experience?.length ?? 0);
  });

  it("marks a cell the Ficha item lacks as a Pendiente", () => {
    const { annexes } = fill({
      fills: [
        {
          annexId: "anexo-2",
          fieldId: "maquinaria",
          from: "ficha-rows",
          list: "machinery",
          ids: ["m1"],
          columns: { equipo: "equipment", cantidad: "hours", propia: "owned" },
        },
      ],
    });

    expect(annexes["anexo-2"]?.maquinaria).toEqual([
      {
        equipo: "Camión tolva 10 m3",
        cantidad: {
          pending: {
            role: "bidder",
            reason: "La Ficha de empresa no tiene machinery.m1.hours.",
          },
        },
        propia: true,
      },
    ]);
  });
});
