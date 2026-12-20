import { describe, expect, it } from "vitest";
import { publicTender } from "../src/tenders/rules";
import { annexesView, technicalView } from "../src/offers/view";
import {
  annexesFrom,
  criterionNote,
  economicFrom,
  shown,
  technicalFrom,
} from "../src/app/chat/offer-values";
import { amountTender } from "./amount-annexes";

const tender = publicTender(amountTender);
const pending = { pending: { role: "bidder" as const, reason: "Falta." } };

describe("a value as the person reads it", () => {
  it("shows each kind of value in Spanish", () => {
    expect(shown(undefined)).toBe("Sin completar");
    expect(shown(pending)).toBe("Pendiente: Falta.");
    expect(shown(true)).toBe("Sí");
    expect(shown(false)).toBe("No");
    expect(shown(145000000, "money")).toBe("CLP 145.000.000");
    expect(shown(3, "number")).toBe("3");
    expect(shown("2025-11-30", "date")).toBe("2025-11-30");
  });
});

describe("the Anexos the person saves", () => {
  const current = {
    "anexo-1": { rut: "76.000.000-0" },
    "anexo-3": { "plazo-dias": pending },
  };
  const form = (values: Record<string, string>) => (name: string) =>
    values[name] ?? "";

  it("take each field the person typed, typed as published", () => {
    expect(
      annexesFrom(
        annexesView(tender, current),
        current,
        form({
          "anexo-1.representante": "  Ana Pérez ",
          "anexo-3.plazo-dias": "10",
          "anexo-3.monto-total": "185000000",
          "anexo-3.acepta-bases": "false",
        }),
      ),
    ).toEqual({
      "anexo-1": { rut: "76.000.000-0", representante: "Ana Pérez" },
      "anexo-3": {
        "plazo-dias": 10,
        "monto-total": 185000000,
        "acepta-bases": false,
      },
    });
  });

  it("keep what the Oferta holds where the person left the field empty", () => {
    expect(
      annexesFrom(annexesView(tender, current), current, form({})),
    ).toEqual(current);
  });
});

describe("the technical offer the person saves", () => {
  it("takes each section the person wrote and keeps the rest", () => {
    const current = { metodologia: "Por quebrada.", seguridad: pending };

    expect(
      technicalFrom(technicalView(tender, current), current, (name) =>
        name === "seguridad" ? " Plan propio. " : "",
      ),
    ).toEqual({ metodologia: "Por quebrada.", seguridad: "Plan propio." });
  });

  it("says which Criterio a section answers, with its guidance", () => {
    const [method, safety] = technicalView(tender, {});

    expect(criterionNote(method)).toBe(
      "Responde al Criterio «Propuesta técnica» (15 %). Secuencia de faenas, frecuencia por quebrada y manejo de residuos.",
    );
    expect(criterionNote(safety)).toBe(
      "Responde al Criterio «Propuesta técnica» (15 %)",
    );
    expect(criterionNote({ ...safety, criterion: null })).toBe(
      "La licitación no publica el Criterio de esta sección",
    );
  });
});

describe("the prices the person confirms", () => {
  const web = {
    kind: "web" as const,
    url: "https://ferreteria.example/saco",
    retrievedOn: "2026-12-18",
  };
  const apu = {
    p1: {
      supplies: [
        {
          id: "s1",
          kind: "material" as const,
          description: "Saco",
          unit: "un",
          yield: 0.5,
        },
        {
          id: "s2",
          kind: "material" as const,
          description: "Rejilla",
          unit: "un",
          yield: 0.1,
        },
      ],
    },
  };
  const economic = {
    p1: {
      unitPrice: pending,
      prices: {
        s1: {
          kind: "material" as const,
          unit: "un",
          amount: 1000,
          source: web,
        },
        s2: pending,
      },
      overheadPct: 15,
      profitPct: 10,
    },
    p2: { unitPrice: pending },
  };
  const current = { apu, economic };
  const read = (typed: Record<string, string>) => (name: string) =>
    typed[name] ?? "";

  it("takes the APU's price, with each corrected Insumo dated by the person", () => {
    const next = economicFrom(
      tender,
      current,
      read({ "supply.p1.s2": "2000", "price.p2": "4500" }),
      "2026-12-19",
    );

    expect(next.p1?.prices).toEqual({
      s1: { kind: "material", unit: "un", amount: 1000, source: web },
      s2: {
        kind: "material",
        unit: "un",
        amount: 2000,
        source: { kind: "user", correctedOn: "2026-12-19" },
      },
    });
    expect(next.p1?.unitPrice).toBe(875);
    expect(next.p2?.unitPrice).toBe(4500);
    expect(next).not.toHaveProperty("p3");
  });

  it("keeps the person's own unit price and new percentages", () => {
    const next = economicFrom(
      tender,
      current,
      read({
        "supply.p1.s2": "2000",
        "overhead.p1": "10",
        "profit.p1": "5",
        "price.p1": "900",
      }),
      "2026-12-19",
    );

    expect(next.p1).toMatchObject({ overheadPct: 10, profitPct: 5 });
    expect(next.p1?.unitPrice).toBe(900);
  });

  it("leaves a price pending while an Insumo still has none and nothing is typed", () => {
    expect(
      economicFrom(tender, current, read({}), "2026-12-19").p1?.unitPrice,
    ).toEqual(pending);
  });

  it("prices an Insumo Finanzas has not priced yet, with the kind and unit of the structure", () => {
    const next = economicFrom(
      tender,
      { apu, economic: {} },
      read({ "supply.p1.s1": "1000", "supply.p1.s2": "2000" }),
      "2026-12-19",
    );

    expect(next.p1?.prices?.s1).toEqual({
      kind: "material",
      unit: "un",
      amount: 1000,
      source: { kind: "user", correctedOn: "2026-12-19" },
    });
    expect(next.p1?.unitPrice).toEqual({
      pending: {
        role: "bidder",
        reason:
          "Indica los gastos generales y la utilidad, o el precio unitario.",
      },
    });
  });
});
