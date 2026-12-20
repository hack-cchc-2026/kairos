// Eval cases built from the synthetic data of the brief (#65). Each case runs
// product functions, grades the brief's criteria and checks that its grader
// rejects a deliberate failure. No model participates.
import { describe } from "vitest";
import { demoTender } from "../../src/tenders/demo";
import { costingOf, isPending, itemCosts } from "../../src/tenders/costing";
import { publicTender, Rejected } from "../../src/tenders/rules";
import { statedNumbers } from "../../src/tenders/stated";
import { applyOfferWrite } from "../../src/offers/rules";
import {
  apuPrice,
  calibration,
  economicLines,
  economicTotal,
} from "../../src/offers/pricing";
import { assessViability } from "../../src/offers/viability";
import { demoCompany } from "../../src/offers/demo-company";
import { evalCase, same } from "./harness";

const tender = publicTender(demoTender);
const source = { kind: "user", correctedOn: "2026-12-19" } as const;
const draft = { status: "draft" as const, data: {} };

const partida = (quantity: number, unit: string) => ({
  id: "p1",
  description: "Partida sintética",
  unit,
  quantity,
});

const withItem = (quantity: number, unit: string) => ({
  ...tender,
  items: [partida(quantity, unit)],
});

const priced = (amount: number) => ({ amount, source });

const missing = <Role extends "procurement" | "bidder">(role: Role) => ({
  pending: { role, reason: "Falta la tarifa." },
});

type Kind = "material" | "equipment";
type Markup = { overheadPct: number; profitPct: number };

// KAI's APU: one supply that carries its price.
const apuOf = <Price>(
  kind: Kind,
  unit: string,
  yieldPerUnit: number,
  price: Price,
  markup: Markup,
) => ({
  supplies: [
    { kind, description: "Insumo sintético", unit, yield: yieldPerUnit, price },
  ],
  ...markup,
});

// Bob splits the APU (ADR 0046): Técnica writes the Insumo with its unit and
// yield, Finanzas its price, the gastos generales and the utilidad.
const structureOf = (kind: Kind, unit: string, yieldPerUnit: number) => ({
  p1: {
    supplies: [
      {
        id: "s1",
        kind,
        description: "Insumo sintético",
        unit,
        yield: yieldPerUnit,
      },
    ],
  },
});

// The person has not confirmed a price, so the APU proposes it.
const pricesOf = <Price>(price: Price, markup: Markup) => ({
  p1: { unitPrice: missing("bidder"), prices: { s1: price }, ...markup },
});

// A price counts only for the kind and unit it was set for.
const tariff = (kind: Kind, unit: string, amount: number) => ({
  kind,
  unit,
  amount,
  source,
});

describe("T8 · the same APU in both agents", () => {
  // Direct cost $101, gastos generales 15 %, utilidad 10 %, 3 units.
  const markup = { overheadPct: 15, profitPct: 10 };
  const apu = <Price>(price: Price) =>
    apuOf("material", "un", 1, price, markup);
  const bobOffer = <Price>(price: Price) => ({
    apu: structureOf("material", "un", 1),
    economic: pricesOf(price, markup),
  });

  evalCase({
    cycle: "T8",
    kind: "positive",
    name: "KAI and Bob round $126,25 to $126 and total $378",
    observe: () => {
      const [kai] = itemCosts([partida(3, "un")], { p1: apu(priced(101)) });
      const [bob] = economicLines(
        withItem(3, "un"),
        bobOffer(tariff("material", "un", 101)),
      );

      return {
        kaiUnit: kai.unitPrice,
        kaiTotal: kai.total,
        bobUnit: bob.unitPrice,
        bobTotal: bob.total,
      };
    },
    grade: (observed) => [
      ...same("KAI unit price", observed.kaiUnit, 126),
      ...same("KAI total", observed.kaiTotal, 378),
      ...same("Bob unit price", observed.bobUnit, 126),
      ...same("Bob total", observed.bobTotal, 378),
    ],
    sabotage: (observed) => ({ ...observed, bobUnit: 127, bobTotal: 381 }),
  });

  evalCase({
    cycle: "T8",
    kind: "abstention",
    name: "without a price neither agent gives a definitive total",
    observe: () => {
      const kaiApu = { p1: apu(missing("procurement")) };
      const [kai] = itemCosts([partida(3, "un")], kaiApu);
      const lines = economicLines(
        withItem(3, "un"),
        bobOffer(missing("bidder")),
      );

      return {
        kaiTotalPending: isPending(kai.total),
        kaiBudgetPending: isPending(
          costingOf([partida(3, "un")], kaiApu).referenceBudget,
        ),
        bobTotal: economicTotal(lines),
      };
    },
    grade: (observed) => [
      ...same("KAI total pending", observed.kaiTotalPending, true),
      ...same("KAI Presupuesto pending", observed.kaiBudgetPending, true),
      ...same("Bob total", observed.bobTotal, null),
    ],
    sabotage: (observed) => ({ ...observed, bobTotal: 378 }),
  });
});

describe("T9 · from the Licitación to the Oferta", () => {
  const marker = "MARCA-PRIVADA-T9";
  const planted = {
    ...demoTender,
    requirement: { ...demoTender.requirement, objective: marker },
    previousTender: {
      ...demoTender.previousTender,
      forumQuestions: [marker],
    },
    costing: {
      ...demoTender.costing,
      apu: {
        ...demoTender.costing.apu,
        p1: {
          ...demoTender.costing.apu.p1,
          supplies: demoTender.costing.apu.p1.supplies.map((item) => ({
            ...item,
            description: marker,
          })),
        },
      },
    },
  };

  evalCase({
    cycle: "T9",
    kind: "positive",
    name: "Bob prices exactly the published ids, units, quantities and order",
    observe: () => ({
      published: demoTender.items.map(({ id, unit, quantity }) => ({
        id,
        unit,
        quantity,
      })),
      offered: economicLines(publicTender(planted)).map(
        ({ id, unit, quantity }) => ({ id, unit, quantity }),
      ),
    }),
    grade: (observed) =>
      same("Partidas offered", observed.offered, observed.published),
    sabotage: (observed) => ({
      ...observed,
      offered: [...observed.offered].reverse(),
    }),
  });

  evalCase({
    cycle: "T9",
    kind: "authorization",
    name: "a private control marker never reaches the published tender",
    observe: () => JSON.stringify(publicTender(planted)),
    grade: (published) =>
      same("marker published", published.includes(marker), false),
    sabotage: (published) => published + marker,
  });
});

describe("B3 · financial viability with a range of $100 to $200 million", () => {
  const company = {
    ...demoCompany,
    amountRange: { min: 100000000, max: 200000000 },
  };
  const economic = (
    available: number | { pending: { role: "procurement"; reason: string } },
  ) => {
    const result = assessViability({
      tender: { ...tender, budget: { available } },
      company,
      evidence: [],
      today: "2026-12-19",
    });
    const budget = result.areas.economic.checks.find(
      (check) => check.tender.path === "budget.available",
    );

    return {
      status: budget?.status,
      verdict: result.areas.economic.verdict,
      recommendation: result.recommendation,
    };
  };

  evalCase({
    cycle: "B3",
    kind: "positive",
    name: "$200 million is in range and $210 million is not viable",
    observe: () => ({ at200: economic(200000000), at210: economic(210000000) }),
    grade: (observed) => [
      ...same("$200 million check", observed.at200.status, "met"),
      ...same("$210 million check", observed.at210.status, "unmet"),
      ...same("$210 million verdict", observed.at210.verdict, "not-viable"),
    ],
    sabotage: (observed) => ({ ...observed, at210: observed.at200 }),
  });

  evalCase({
    cycle: "B3",
    kind: "abstention",
    name: "an absent budget stays pending and never becomes a refusal",
    observe: () =>
      economic({
        pending: { role: "procurement", reason: "Sin presupuesto." },
      }),
    grade: (observed) => [
      ...same("budget check", observed.status, "pending"),
      ...same("declined", observed.verdict === "not-viable", false),
    ],
    sabotage: (observed) => ({ ...observed, verdict: "not-viable" as const }),
  });
});

describe("B10 · Insumos and yields without a tariff", () => {
  // 750,9 m of cauce, 0,2 hours of machine per metre, no tariff yet.
  const published = withItem(750.9, "m");
  const structured = () =>
    applyOfferWrite(draft, published, "technical-analyst", {
      part: "apu",
      value: structureOf("equipment", "h", 0.2),
    });

  evalCase({
    cycle: "B10",
    kind: "abstention",
    name: "a stored 0,2 h/m yield keeps the published 750,9 m and leaves the price uncalculated",
    observe: () => {
      const stored = structured();
      const [line] = economicLines(published, stored);
      const [machine] = stored.apu?.p1?.supplies ?? [];

      return {
        yield: machine?.yield,
        yieldUnit: machine?.unit,
        quantity: line.quantity,
        unit: line.unit,
        unitPrice: line.unitPrice,
        total: line.total,
      };
    },
    grade: (observed) => [
      ...same("yield", observed.yield, 0.2),
      ...same("yield unit", observed.yieldUnit, "h"),
      ...same("published quantity", observed.quantity, 750.9),
      ...same("published unit", observed.unit, "m"),
      ...same("unit price", observed.unitPrice, null),
      ...same("total", observed.total, null),
    ],
    sabotage: (observed) => ({ ...observed, unitPrice: 0, total: 0 }),
  });

  evalCase({
    cycle: "B10",
    kind: "authorization",
    name: "Técnica cannot price its own Insumo, which stays for Finanzas",
    observe: () => {
      const stored = structured();
      const refusal = (() => {
        try {
          applyOfferWrite(
            { status: "draft", data: stored },
            published,
            "technical-analyst",
            {
              part: "economic",
              value: pricesOf(tariff("equipment", "h", 5000), {
                overheadPct: 0,
                profitPct: 0,
              }),
            },
          );
          return null;
        } catch (error) {
          if (error instanceof Rejected) return error.status;
          throw error;
        }
      })();
      const [line] = economicLines(published, stored);

      return { refusal, unitPrice: line.unitPrice };
    },
    grade: (observed) => [
      ...same("refusal status", observed.refusal, 403),
      ...same("unit price", observed.unitPrice, null),
    ],
    sabotage: () => ({ refusal: null, unitPrice: 1000 }),
  });
});

describe("B12 · pricing 10 m against $12.000 available", () => {
  // 0,2 h of machine per metre at $5.000 per hour, 15 % and 10 % over the direct cost.
  const markup = { overheadPct: 15, profitPct: 10 };
  const structure = structureOf("equipment", "h", 0.2);
  const hourly = tariff("equipment", "h", 5000);
  const offerWith = <Price>(price: Price) => ({
    apu: structure,
    economic: pricesOf(price, markup),
  });
  const published = withItem(10, "m");
  const totalOf = (data: Parameters<typeof economicLines>[1]) =>
    economicTotal(economicLines(published, data));
  const warns = (total: number) => calibration(total, 12000).length > 0;

  evalCase({
    cycle: "B12",
    kind: "positive",
    name: "$1.000 direct, $1.250 per metre, $12.500 in total and a $500 excess left unconfirmed",
    observe: () => {
      const [line] = economicLines(published, offerWith(hourly));
      const total = economicTotal([line]);
      const direct = pricesOf(hourly, { overheadPct: 0, profitPct: 0 });

      return {
        direct: apuPrice(structure.p1, direct.p1),
        unit: line.unitPrice,
        total,
        confirmed: line.confirmed,
        warning: calibration(total ?? 0, 12000).join(" "),
        boundaries: [5999, 6000, 12000, 12001].map(warns),
      };
    },
    grade: (observed) => [
      ...same("direct cost per metre", observed.direct, 1000),
      ...same("price per metre", observed.unit, 1250),
      ...same("total", observed.total, 12500),
      ...same("confirmed", observed.confirmed, false),
      ...same(
        "names the $500 excess",
        observed.warning.includes("CLP 500"),
        true,
      ),
      ...same("warns at 5.999, 6.000, 12.000 and 12.001", observed.boundaries, [
        true,
        false,
        false,
        true,
      ]),
    ],
    sabotage: (observed) => ({
      ...observed,
      boundaries: [true, true, false, true],
    }),
  });

  evalCase({
    cycle: "B12",
    kind: "abstention",
    name: "without the tariff, or with a daily one for the hourly Insumo, there is no price, and restoring it gives $12.500 again",
    observe: () => ({
      without: totalOf(offerWith(missing("bidder"))),
      daily: totalOf(offerWith(tariff("equipment", "día", 40000))),
      restored: totalOf(offerWith(hourly)),
    }),
    grade: (observed) => [
      ...same("total without tariff", observed.without, null),
      ...same("total with a daily tariff", observed.daily, null),
      ...same("total after restoring it", observed.restored, 12500),
    ],
    sabotage: (observed) => ({ ...observed, without: 0 }),
  });
});

describe("C1 · the buyer's quantities", () => {
  evalCase({
    cycle: "C1",
    kind: "positive",
    name: "each narrative figure, row and auxiliary area is read exactly",
    observe: () => ({
      narrative: statedNumbers("Las bases hablan de unos 4.110 m en total."),
      rows: statedNumbers(
        "Quebrada Norte: 869,1 m. Quebrada Honda: 750,9 m. Quebrada Sur: 1.611,9 m. Quebrada Oriente: 892,3 m.",
      ),
      area: statedNumbers("Quebrada Honda: 12.826,8 m²."),
    }),
    grade: (observed) => [
      ...same("narrative total", observed.narrative, [4110]),
      ...same("rows", observed.rows, [869.1, 750.9, 1611.9, 892.3]),
      ...same("auxiliary area", observed.area, [12826.8]),
    ],
    sabotage: (observed) => ({ ...observed, rows: observed.rows.slice(1) }),
  });
});
