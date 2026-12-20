import { describe, expect, it } from "vitest";
import { verifySources } from "../src/server/files";
import { citedData, previous } from "../src/tenders/demo-previous";
import {
  awaitingRebuild,
  confirmationIssues,
  confirmedAmounts,
  fact,
  isAmount,
  need as needSchema,
  reconstruct,
  unconfirmedAmounts,
  withNeed,
  withoutParts,
  type Fact,
  type Need,
} from "../src/tenders/history";
import { DEMO_PUBLISHED_AT, demoTender } from "../src/tenders/demo";
import {
  applyTenderWrite,
  findPending,
  publishIssues,
  Rejected,
} from "../src/tenders/rules";
import { day, type TenderDocument } from "../src/tenders/schema";
import { readPreviousTender } from "./previous-tender";
import { rebuiltPrevious, toConfirm } from "./rebuilt";

const draft = (data: TenderDocument = {}) => ({
  status: "draft" as const,
  data,
});

const empty: TenderDocument = {};

const fichaOf = (writes: ReturnType<typeof reconstruct>["writes"]) =>
  writes.reduce(
    (data, write) => applyTenderWrite(draft(data), "history-analyst", write),
    empty,
  );

const unchanged: Need = { previousTender: "2345-96-LR26", changes: [] };

const actaOf = (page: string) => [
  {
    id: "acta",
    name: "acta.pdf",
    pages: ["Licitación pública ID: «2345-96-LR26».\n" + page],
  },
];

const extraction = async () => {
  const files = await readPreviousTender();

  return { files, facts: citedData(files.map((file) => file.id)) };
};

const replace = (facts: Fact[], path: string, change: Partial<Fact>) =>
  facts.map((fact) => (fact.path === path ? { ...fact, ...change } : fact));

const quantities = (ficha: TenderDocument) =>
  ficha.items?.map((item) => item.quantity);

const sourced = (ficha: TenderDocument, pattern: RegExp) =>
  Object.keys(ficha.sources ?? {}).filter((path) => pattern.test(path));

const amountsToConfirm = [
  "previousTender.estimatedAmount",
  "previousTender.awardedAmount",
  "previousTender.unitAmounts",
].map((path) => ({ path, ...toConfirm.pending, placed: true }));

describe("reconstructing the previous tender from its PDFs", () => {
  it("leaves the four parts of the Ficha as a draft, each datum with its source page", async () => {
    const { files, facts } = await extraction();
    const result = reconstruct({ need: unchanged, facts }, files);
    const ficha = fichaOf(result.writes);

    expect(result.pending).toEqual([
      ...amountsToConfirm,
      {
        path: "budget.available",
        role: "finance",
        reason: expect.any(String),
        placed: true,
      },
    ]);
    expect(result.unverified).toEqual([]);
    expect(result.questions).toEqual([]);
    expect(ficha).toEqual({
      ...previous,
      previousTender: rebuiltPrevious,
      budget: {
        available: { pending: { role: "finance", reason: expect.any(String) } },
      },
      sources: expect.any(Object),
    });
    expect(Object.keys(ficha.sources ?? {}).sort()).toEqual(
      facts.map((fact) => fact.path).sort(),
    );

    for (const [path, source] of Object.entries(ficha.sources ?? {})) {
      const fact = facts.find((entry) => entry.path === path);

      expect(source).toEqual(fact?.citation);
      expect(verifySources([source], files)).toHaveLength(1);
    }
  });

  it("opens the page that holds each datum", async () => {
    const { files, facts } = await extraction();
    const { sources } = fichaOf(
      reconstruct({ need: unchanged, facts }, files).writes,
    );
    const page = (path: string) => {
      const source = sources?.[path];
      const file = files.find((entry) => entry.id === source?.attachmentId);

      return [file?.name, source?.page];
    };

    expect(page("previousTender.awardedAmount")).toEqual([
      "2345-96-LR26 acta de adjudicación (sintético).pdf",
      1,
    ]);
    expect(page("items.2.quantity")).toEqual([
      "2345-96-LR26 anexos (sintético).pdf",
      2,
    ]);
    expect(page("requirement.scope")).toEqual([
      "2345-96-LR26 bases técnicas (sintético).pdf",
      2,
    ]);
  });

  it("records what the previous tender said about its bases, annexes, criteria and schedule, each with its page", async () => {
    const { files, facts } = await extraction();
    const ficha = fichaOf(
      reconstruct({ need: unchanged, facts }, files).writes,
    );

    expect(ficha.previousTender?.bases?.technical?.[0]).toEqual({
      title: demoTender.bases.technical[0].title,
      text: demoTender.bases.technical[0].text,
    });
    expect(ficha.previousTender?.annexes?.map(({ title }) => title)).toEqual(
      demoTender.annexes.map(({ title }) => title),
    );
    expect(ficha.previousTender?.criteria).toEqual(
      demoTender.criteria.items.map(({ name, weight }) => ({ name, weight })),
    );
    expect(ficha.previousTender?.schedule?.award).toBe("2026-10-23");
    expect(
      sourced(ficha, /^previousTender\.(bases|annexes|criteria|schedule)\./),
    ).toEqual(
      expect.arrayContaining([
        "previousTender.bases.technical.0.text",
        "previousTender.annexes.0.title",
        "previousTender.criteria.0.weight",
        "previousTender.schedule.award",
      ]),
    );
  });

  it("never takes a fact for the new tender's own bases, criteria, annexes or schedule", () => {
    for (const path of [
      "bases.technical.0.text",
      "annexes.0.title",
      "criteria.items.0.weight",
      "schedule.award",
    ])
      expect(
        fact.safeParse({
          path,
          value: "x",
          citation: { attachmentId: "a", page: 1, quote: "x" },
        }).success,
      ).toBe(false);
  });

  it.each([
    ["an element of a list without its position", "items.description"],
    ["a list without its position", "requirement.exclusions"],
    ["a list element without its field", "items.0"],
    ["a position with a leading zero", "items.01.quantity"],
    ["a position past the facts a call carries", "items.500.quantity"],
    ["the inside of a Pendiente", "requirement.scope.pending.role"],
    ["a field the part does not have", "general.foo"],
    ["a group of fields", "general.buyer"],
  ])("refuses a fact whose path names %s", (_, path) => {
    expect(
      fact.safeParse({
        path,
        value: "x",
        citation: { attachmentId: "a", page: 1, quote: "x" },
      }).success,
    ).toBe(false);
  });

  it.each([
    "items.0.description",
    "items.499.quantity",
    "requirement.exclusions.1",
    "previousTender.bases.technical.0.title",
    "previousTender.schedule.award",
    "general.buyer.name",
  ])("accepts a fact whose path names the datum %s", (path) => {
    expect(
      fact.safeParse({
        path,
        value: "x",
        citation: { attachmentId: "a", page: 1, quote: "x" },
      }).success,
    ).toBe(true);
  });

  it("records a datum whose quote is not on its page as a Pendiente, never the value", async () => {
    const { files, facts } = await extraction();
    const [awardedAmount] = facts.filter(
      (fact) => fact.path === "previousTender.awardedAmount",
    );
    const moved = replace(facts, "previousTender.awardedAmount", {
      value: 999000000,
      citation: { ...awardedAmount.citation, page: 2 },
    });
    const result = reconstruct({ need: unchanged, facts: moved }, files);
    const ficha = fichaOf(result.writes);

    expect(ficha.previousTender?.awardedAmount).toEqual({
      pending: {
        role: "procurement",
        reason: expect.stringContaining("licitación anterior"),
      },
    });
    expect(ficha.sources?.["previousTender.awardedAmount"]).toBeUndefined();
    expect(result.unverified).toEqual(["previousTender.awardedAmount"]);
    expect(findPending(ficha)).toEqual([
      {
        path: "previousTender.estimatedAmount",
        message: "Dato pendiente: procurement.",
      },
      {
        path: "previousTender.awardedAmount",
        message: "Dato pendiente: procurement.",
      },
      {
        path: "previousTender.unitAmounts",
        message: "Dato pendiente: procurement.",
      },
      { path: "budget.available", message: "Dato pendiente: finance." },
    ]);
  });

  it("keeps the name, the Partida text and the bidders without a verified quote as Pendientes in place", async () => {
    const { files, facts } = await extraction();
    const invented = replace(facts, "general.name", {
      value: "Servicio inventado",
      citation: {
        attachmentId: files[0].id,
        page: 1,
        quote: "Servicio inventado",
      },
    }).filter(
      (fact) =>
        fact.path !== "previousTender.bidders" &&
        fact.path !== "items.1.description" &&
        fact.path !== "items.2.unit",
    );
    const result = reconstruct({ need: unchanged, facts: invented }, files);
    const ficha = fichaOf(result.writes);
    const unsupported = {
      pending: { role: "procurement", reason: expect.any(String) },
    };
    const placed = (path: string) => ({
      path,
      role: "procurement",
      reason: expect.any(String),
      placed: true,
    });

    expect(ficha.general).toEqual({ ...previous.general, name: unsupported });
    expect(ficha.previousTender).toEqual({
      ...rebuiltPrevious,
      bidders: unsupported,
    });
    const [question] = result.questions;

    expect(ficha.items?.[1].description).toEqual(unsupported);
    expect(ficha.items?.[2].unit).toEqual(unsupported);
    expect(question.text).toContain("p3");
    expect(ficha.items?.[2].quantity).toEqual({
      pending: {
        role: "requester",
        reason: expect.stringContaining(question.text),
      },
    });
    expect(result.unverified).toEqual(["general.name", "items.2.quantity"]);
    expect(
      sourced(ficha, /^general\.name$|bidders$|1\.description|2\.unit/),
    ).toEqual(["previousTender.background.0.bidders"]);
    expect(result.pending).toEqual([
      ...amountsToConfirm,
      placed("previousTender.bidders"),
      placed("general.name"),
      { ...placed("items.2.quantity"), role: "requester" },
      placed("items.1.description"),
      placed("items.2.unit"),
      { ...placed("budget.available"), role: "finance" },
    ]);
  });

  it("refuses a value the schema rejects even with a verified quote", async () => {
    const { files, facts } = await extraction();
    const result = reconstruct(
      {
        need: unchanged,
        facts: replace(facts, "previousTender.publishedOn", {
          value: "23-07-2026",
        }),
      },
      files,
    );

    const ficha = fichaOf(result.writes);

    expect(ficha.previousTender?.publishedOn).toEqual({
      pending: { role: "procurement", reason: expect.any(String) },
    });
    expect(ficha.sources?.["previousTender.publishedOn"]).toBeUndefined();
    expect(result.unverified).toEqual(["previousTender.publishedOn"]);
  });

  it.each([
    ["previousTender.publishedOn", "2026-07-24", "procurement"],
    ["items.0.quantity", 85, "requester"],
    ["general.contract.durationMonths", 24, "requester"],
  ])(
    "keeps %s only when its quote states that value",
    async (path, value, role) => {
      const { files, facts } = await extraction();
      const result = reconstruct(
        { need: unchanged, facts: replace(facts, path, { value }) },
        files,
      );
      const ficha = fichaOf(result.writes);
      const stored = path
        .split(".")
        .reduce<unknown>(
          (node, key) =>
            node && typeof node === "object"
              ? (node as Record<string, unknown>)[key]
              : undefined,
          ficha,
        );

      expect(result.unverified).toContain(path);
      expect(stored).toMatchObject({ pending: { role } });
      expect(ficha.sources?.[path]).toBeUndefined();
    },
  );

  it("refuses a quantity whose quote ends inside its number", async () => {
    const { files, facts } = await extraction();
    const [quantity] = facts.filter((fact) => fact.path === "items.0.quantity");
    const result = reconstruct(
      {
        need: unchanged,
        facts: replace(facts, "items.0.quantity", {
          value: 8,
          citation: {
            ...quantity.citation,
            quote: "Cantidad de la Partida p1: 8",
          },
        }),
      },
      files,
    );

    expect(result.unverified).toEqual(["items.0.quantity"]);
    expect(fichaOf(result.writes).items?.[0].quantity).toMatchObject({
      pending: { role: "requester" },
    });
  });

  it("quotes what the PDF says in an amount's Pendiente, never the value the analyst read", async () => {
    const { files, facts } = await extraction();
    const result = reconstruct(
      {
        need: unchanged,
        facts: replace(facts, "previousTender.awardedAmount", { value: 1 }),
      },
      files,
    );

    expect(fichaOf(result.writes).previousTender?.awardedAmount).toEqual({
      pending: {
        role: "procurement",
        reason:
          "Confirma el monto: el PDF «2345-96-LR26 acta de adjudicación (sintético).pdf» dice «Monto adjudicado: $234.892.700 impuestos incluidos.» en la página 1.",
      },
    });
  });

  it("keeps the PDF name and the quote of an amount's Pendiente within its 500 characters", () => {
    const quote = "Monto adjudicado: $234.892.700. " + "Glosa ".repeat(70);
    const files = [
      {
        id: "acta",
        name: "Acta ".repeat(60) + ".pdf",
        pages: ["Licitación pública ID: «2345-96-LR26».\n" + quote],
      },
    ];
    const result = reconstruct(
      {
        need: unchanged,
        facts: [
          {
            path: "previousTender.awardedAmount",
            value: 234892700,
            citation: { attachmentId: "acta", page: 1, quote },
          },
        ],
      },
      files,
    );
    const awarded = fichaOf(result.writes).previousTender?.awardedAmount;

    expect(awarded).toMatchObject({
      pending: {
        reason: expect.stringMatching(
          /^Confirma el monto: el PDF «Acta .*…» dice «Monto adjudicado: \$234\.892\.700\. Glosa .*…» en la página 1\.$/,
        ),
      },
    });
    expect(
      fichaOf(result.writes).sources?.["previousTender.awardedAmount"],
    ).toEqual({
      attachmentId: "acta",
      page: 1,
      quote: quote.trim(),
    });
  });

  it.each([
    [
      "previousTender.awardedAmount",
      234,
      "Monto adjudicado: $234.892.700 impuestos incluidos.",
      "Monto adjudicado: $234.",
    ],
    [
      "items.0.quantity",
      1,
      "Cantidad de la Partida p1: 1,5",
      "Cantidad de la Partida p1: 1,",
    ],
    [
      "previousTender.estimatedAmount",
      250000,
      "Monto total estimado de la contratación: $250.000.000 impuestos incluidos.",
      "Monto total estimado de la contratación: $250.000.",
    ],
  ])(
    "refuses %s from a quote that stops inside the page's number",
    (path, value, page, quote) => {
      const files = actaOf(page);
      const result = reconstruct(
        {
          need: unchanged,
          facts: [
            { path, value, citation: { attachmentId: "acta", page: 1, quote } },
          ],
        },
        files,
      );

      expect(result.unverified).toEqual([path]);
      expect(fichaOf(result.writes).sources?.[path]).toBeUndefined();
    },
  );

  it.each([
    ["previousTender.bidders", "previousTender.background.0.bidders"],
    ["previousTender.criteria.0.weight", "previousTender.criteria.1.weight"],
    ["items.0.quantity", "items.1.quantity"],
    ["general.contract.durationMonths", "items.3.quantity"],
    [
      "previousTender.publishedOn",
      "previousTender.schedule.answersPublication",
    ],
    ["previousTender.awardedOn", "previousTender.schedule.award"],
    ["previousTender.schedule.closing", "previousTender.schedule.opening"],
  ])("refuses %s cited from the statement of %s", async (path, other) => {
    const { files, facts } = await extraction();
    const [stated] = facts.filter((fact) => fact.path === other);
    const result = reconstruct(
      {
        need: unchanged,
        facts: replace(facts, path, {
          value: stated.value,
          citation: stated.citation,
        }),
      },
      files,
    );

    expect(result.unverified).toEqual([path]);
    expect(fichaOf(result.writes).sources?.[path]).toBeUndefined();
  });

  it.each([
    [
      "items.0.quantity",
      85000,
      "Cantidad de la Partida p1: 85.000 m2. Cantidad de la Partida p1: 90.000 m2.",
    ],
  ])(
    "refuses %s from a quote that states other candidates for it",
    (path, value, quote) => {
      const unit = "Unidad de la Partida p1: «m2».";
      const files = actaOf(unit + "\n" + quote);
      const cite = (said: string) => ({
        attachmentId: "acta",
        page: 1,
        quote: said,
      });
      const result = reconstruct(
        {
          need: unchanged,
          facts: [
            { path: "items.0.unit", value: "m2", citation: cite(unit) },
            { path, value, citation: cite(quote) },
          ],
        },
        files,
      );

      expect(result.unverified).toEqual([path]);
    },
  );

  it.each([
    [
      "previousTender.publishedOn",
      "2026-07-23",
      "Licitación no publicada el 23-07-2026.",
    ],
    ["previousTender.awardedOn", "2026-10-23", "No adjudicada el 23-10-2026."],
    ["previousTender.bidders", 0, "Sin oferentes: 0."],
    [
      "previousTender.schedule.questionsEnd",
      "2026-08-01",
      "Inicio del período de preguntas: 01-08-2026.",
    ],
    [
      "previousTender.schedule.award",
      "2026-10-23",
      "Fecha de adjudicación: 23-10-2026.",
    ],
    ["previousTender.schedule.closing", "2026-08-24", "Cierre: 24-08-2026."],
    ["previousTender.criteria.1.weight", 40, "Ponderación: 40%."],
    [
      "previousTender.background.1.bidders",
      6,
      "Oferentes de la licitación antecedente: 6.",
    ],
    ["items.0.quantity", 300, "Cantidad: 300 m2."],
    ["general.contract.durationMonths", 12, "Plazo: 12 meses."],
    ["general.openingStages", 2, "Etapas: 2."],
  ])(
    "refuses %s unless its quote names it in its full affirmative form",
    (path, value, quote) => {
      const files = actaOf(quote);
      const result = reconstruct(
        {
          need: unchanged,
          facts: [
            { path, value, citation: { attachmentId: "acta", page: 1, quote } },
          ],
        },
        files,
      );

      expect(result.unverified).toEqual([path]);
    },
  );

  describe("requiring the unit each measured datum represents", () => {
    const unit = "Unidad de la Partida p1: «m2».";
    const check = (path: string, value: Fact["value"], quote: string) => {
      const files = actaOf(quote + "\n" + unit);
      const cite = (said: string) => ({
        attachmentId: "acta",
        page: 1,
        quote: said,
      });

      return reconstruct(
        {
          need: unchanged,
          facts: [
            { path: "items.0.unit", value: "m2", citation: cite(unit) },
            { path, value, citation: cite(quote) },
          ],
        },
        files,
      ).unverified;
    };

    it.each([
      ["general.contract.durationMonths", 12, "Plazo del contrato: 12 días."],
      ["general.contract.durationMonths", 12, "Plazo del contrato: 12."],
      ["general.contract.durationMonths", 2, "Plazo del contrato: 2 años."],
      ["items.0.quantity", 300, "Cantidad de la Partida p1: 300 m3."],
      ["items.0.quantity", 300, "Cantidad de la Partida p1: 300."],
      ["items.0.quantity", 300, "Cantidad de la Partida p1: 300 m2 3."],
      [
        "previousTender.criteria.0.weight",
        0.6,
        "Ponderación del criterio 1: 0,6.",
      ],
      ["previousTender.bidders", 3, "Ofertas recibidas: 3 días."],
      [
        "general.openingStages",
        2,
        "Etapas de apertura de las ofertas: 2 meses.",
      ],
    ])("refuses %s = %s from “%s”", (path, value, quote) => {
      expect(check(path, value, quote)).toEqual([path]);
    });

    it.each([
      ["general.contract.durationMonths", 1, "Plazo del contrato: 1 mes."],
      [
        "general.contract.durationMonths",
        24,
        "Plazo del contrato: 24 meses desde el acta de inicio.",
      ],
      ["items.0.quantity", 300, "Cantidad de la Partida p1: 300 m2."],
      [
        "previousTender.criteria.0.weight",
        60,
        "Ponderación del criterio 1: 60%.",
      ],
      ["previousTender.bidders", 3, "Ofertas recibidas: 3 oferentes."],
      ["previousTender.bidders", 3, "Ofertas recibidas: 3."],
    ])("keeps %s = %s from “%s”", (path, value, quote) => {
      expect(check(path, value, quote)).toEqual([]);
    });

    it("refuses a Partida's quantity while its unit has no verified quote", () => {
      const quote = "Cantidad de la Partida p2: 300 m2.";
      const files = actaOf(quote);

      expect(
        reconstruct(
          {
            need: unchanged,
            facts: [
              {
                path: "items.1.quantity",
                value: 300,
                citation: { attachmentId: "acta", page: 1, quote },
              },
            ],
          },
          files,
        ).unverified,
      ).toEqual(["items.1.quantity"]);
    });
  });

  it("ties every number and date of the previous tender's PDFs to its quote", async () => {
    const { files, facts } = await extraction();
    const altered = facts.flatMap((fact): Fact[] =>
      isAmount(fact.path)
        ? []
        : typeof fact.value === "number"
          ? [{ ...fact, value: fact.value + 1 }]
          : day.safeParse(fact.value).success
            ? [{ ...fact, value: "1999-01-01" }]
            : [],
    );

    expect(altered.length).toBeGreaterThan(10);

    for (const fact of altered)
      expect(
        reconstruct(
          { need: unchanged, facts: replace(facts, fact.path, fact) },
          files,
        ).unverified,
      ).toContain(fact.path);
  });

  it("accepts values written in Chilean formats", async () => {
    const page =
      "Unidad de la Partida p1: «m2».\nCantidad de la partida p1: 1.234,5 m2.\nFecha de adjudicación: 23/10/2026.\nMonto adjudicado: $ 234.892.700.\nOfertas recibidas: 10 oferentes.";
    const files = actaOf(page);
    const cite = (quote: string) => ({ attachmentId: "acta", page: 1, quote });
    const result = reconstruct(
      {
        need: unchanged,
        facts: [
          {
            path: "items.0.unit",
            value: "m2",
            citation: cite("Unidad de la Partida p1: «m2»."),
          },
          {
            path: "items.0.quantity",
            value: 1234.5,
            citation: cite("Cantidad de la partida p1: 1.234,5 m2."),
          },
          {
            path: "previousTender.awardedOn",
            value: "2026-10-23",
            citation: cite("Fecha de adjudicación: 23/10/2026."),
          },
          {
            path: "previousTender.bidders",
            value: 10,
            citation: cite("Ofertas recibidas: 10 oferentes."),
          },
        ],
      },
      files,
    );
    const ficha = fichaOf(result.writes);

    expect(result.unverified).toEqual([]);
    expect(ficha.previousTender?.awardedOn).toBe("2026-10-23");
    expect(ficha.items?.[0].quantity).toBe(1234.5);
    expect(Object.keys(ficha.sources ?? {}).sort()).toEqual([
      "items.0.quantity",
      "items.0.unit",
      "previousTender.awardedOn",
      "previousTender.bidders",
    ]);
  });

  describe("keeping each Partida the PDFs name", () => {
    const procurement = {
      pending: { role: "procurement", reason: expect.any(String) },
    };
    const asked = (question: string) => ({
      pending: { role: "requester", reason: expect.stringContaining(question) },
    });

    it("keeps a Partida whose previous row the PDFs leave out, with that row as Pendientes", async () => {
      const { files, facts } = await extraction();
      const result = reconstruct(
        {
          need: unchanged,
          facts: facts.filter(
            (fact) =>
              !fact.path.startsWith("items.") || /^items\.1\./.test(fact.path),
          ),
        },
        files,
      );
      const ficha = fichaOf(result.writes);
      const [question] = result.questions;

      expect(result.withheld).toEqual([]);
      expect(question).toEqual({
        dimension: "quantities",
        role: "requester",
        text: expect.stringContaining("p1"),
      });
      expect(ficha.items).toEqual([
        {
          id: "p1",
          description: procurement,
          unit: procurement,
          quantity: asked(question.text),
        },
        previous.items[1],
      ]);
      expect(result.pending).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            path: "items.0.description",
            role: "procurement",
            placed: true,
          }),
          expect.objectContaining({
            path: "items.0.unit",
            role: "procurement",
            placed: true,
          }),
          expect.objectContaining({
            path: "items.0.quantity",
            role: "requester",
            placed: true,
          }),
        ]),
      );
    });

    it("keeps the Partidas on both sides of a missing row", async () => {
      const { files, facts } = await extraction();
      const ficha = fichaOf(
        reconstruct(
          {
            need: unchanged,
            facts: facts.filter((fact) => !/^items\.[13]\./.test(fact.path)),
          },
          files,
        ).writes,
      );

      expect(ficha.items?.map((item) => item.id)).toEqual(["p1", "p2", "p3"]);
      expect(ficha.items?.[0]).toEqual(previous.items[0]);
      expect(ficha.items?.[1]).toMatchObject({
        description: procurement,
        unit: procurement,
        quantity: { pending: { role: "requester" } },
      });
      expect(ficha.items?.[2]).toEqual(previous.items[2]);
    });

    it("keeps a Partida that only a refused value names", async () => {
      const { files, facts } = await extraction();
      const result = reconstruct(
        {
          need: unchanged,
          facts: replace(
            facts.filter(
              (fact) =>
                !/^items\.3\.(description|unit|specifications)$/.test(
                  fact.path,
                ),
            ),
            "items.3.quantity",
            { value: 121 },
          ),
        },
        files,
      );
      const ficha = fichaOf(result.writes);
      const [question] = result.questions;

      expect(result.unverified).toEqual(["items.3.quantity"]);
      expect(question.text).toContain("p4");
      expect(ficha.items?.map((item) => item.id)).toEqual([
        "p1",
        "p2",
        "p3",
        "p4",
      ]);
      expect(ficha.items?.[3]).toEqual({
        id: "p4",
        description: procurement,
        unit: procurement,
        quantity: asked(question.text),
      });
    });
  });

  it("cannot leave a publishable tender without Partidas when the PDFs name none", async () => {
    const { files, facts } = await extraction();
    const result = reconstruct(
      {
        need: {
          previousTender: "2345-96-LR26",
          changes: [
            { dimension: "quantities" },
            { dimension: "budget", value: 1 },
          ],
        },
        facts: facts.filter((fact) => !fact.path.startsWith("items.")),
      },
      files,
    );

    expect(
      publishIssues(
        {
          ...demoTender,
          items: [],
          ...fichaOf(result.writes),
        },
        new Date(DEMO_PUBLISHED_AT),
      ).map((issue) => issue.path),
    ).toEqual([
      "items",
      "previousTender.estimatedAmount",
      "previousTender.awardedAmount",
      "previousTender.unitAmounts",
      "costing.referenceBudget",
      "findings.minimum-content-1",
    ]);
  });

  it("writes no part it has no data for", async () => {
    const { files, facts } = await extraction();
    const result = reconstruct(
      {
        need: unchanged,
        facts: facts.filter((fact) => !fact.path.startsWith("items.")),
      },
      files,
    );

    expect(result.writes.map((write) => write.part)).toEqual([
      "requirement",
      "previousTender",
      "general",
      "sources",
      "budget",
    ]);
    const [question] = result.questions;

    expect(question.dimension).toBe("quantities");
    expect(result.pending).toEqual([
      ...amountsToConfirm,
      {
        path: "items",
        role: "procurement",
        reason: expect.any(String),
        placed: false,
      },
      {
        path: "items",
        role: "requester",
        reason: expect.stringContaining(question.text),
        placed: false,
      },
      {
        path: "budget.available",
        role: "finance",
        reason: expect.any(String),
        placed: true,
      },
    ]);
  });

  it.each([
    ["the need reopens the quantities", [{ dimension: "quantities" as const }]],
    ["the PDFs name no Partida", []],
  ])(
    "reports an open quantities question as a Requirente Pendiente when %s and no Partida is known",
    async (_, changes) => {
      const { files, facts } = await extraction();
      const result = reconstruct(
        {
          need: { previousTender: "2345-96-LR26", changes },
          facts: facts.filter((fact) => !fact.path.startsWith("items.")),
        },
        files,
      );
      const [question] = result.questions;

      expect(question).toMatchObject({
        dimension: "quantities",
        role: "requester",
      });
      expect(result.withheld).toEqual(["items"]);
      expect(result.pending).toContainEqual({
        path: "items",
        role: "requester",
        reason: expect.stringContaining(question.text),
        placed: false,
      });
    },
  );

  it("leaves the missing Partidas to Abastecimiento when the need answers every quantity", async () => {
    const { files, facts } = await extraction();
    const result = reconstruct(
      {
        need: {
          previousTender: "2345-96-LR26",
          changes: [{ dimension: "quantities", value: { p1: 5 } }],
        },
        facts: facts.filter((fact) => !fact.path.startsWith("items.")),
      },
      files,
    );

    expect(result.questions).toEqual([]);
    expect(result.pending.filter((entry) => entry.path === "items")).toEqual([
      {
        path: "items",
        role: "procurement",
        reason: expect.any(String),
        placed: false,
      },
    ]);
  });
});

describe("asking only about what changes in the recompra", () => {
  it("asks about each dimension the need says changes and leaves it pending with its role", async () => {
    const { files, facts } = await extraction();
    const need: Need = {
      previousTender: "2345-96-LR26",
      changes: [{ dimension: "quantities" }, { dimension: "deadlines" }],
    };
    const result = reconstruct({ need, facts }, files);
    const ficha = fichaOf(result.writes);
    const unanswered = (question: string) => ({
      pending: { role: "requester", reason: expect.stringContaining(question) },
    });

    expect(
      result.questions.map(({ dimension, role }) => [dimension, role]),
    ).toEqual([
      ["quantities", "requester"],
      ["deadlines", "requester"],
    ]);

    const [askQuantities, askDeadlines] = result.questions.map(
      (question) => question.text,
    );

    expect(quantities(ficha)).toEqual(
      previous.items.map(() => unanswered(askQuantities)),
    );
    expect(ficha.general?.contract.durationMonths).toEqual(
      unanswered(askDeadlines),
    );
    expect(sourced(ficha, /quantity|durationMonths/)).toEqual([]);
    expect(ficha.previousTender).toEqual(rebuiltPrevious);
    expect(ficha.requirement).toEqual(previous.requirement);
    expect(findPending(ficha).map((issue) => issue.path)).toEqual([
      "previousTender.estimatedAmount",
      "previousTender.awardedAmount",
      "previousTender.unitAmounts",
      "general.contract.durationMonths",
      "items.0.quantity",
      "items.1.quantity",
      "items.2.quantity",
      "items.3.quantity",
      "budget.available",
    ]);
  });

  it("asks about what the previous tender lacks, even when the need does not change it", async () => {
    const { files, facts } = await extraction();
    const result = reconstruct(
      {
        need: unchanged,
        facts: facts.filter(
          (fact) =>
            fact.path !== "general.contract.durationMonths" &&
            fact.path !== "previousTender.estimatedAmount",
        ),
      },
      files,
    );
    const ficha = fichaOf(result.writes);

    expect(
      result.questions.map(({ dimension, role }) => [dimension, role]),
    ).toEqual([
      ["deadlines", "requester"],
      ["budget", "finance"],
    ]);
    expect(ficha.general?.contract.durationMonths).toMatchObject({
      pending: { role: "requester" },
    });
    expect(ficha.previousTender?.estimatedAmount).toMatchObject({
      pending: { role: "procurement" },
    });
    expect(ficha.budget?.available).toEqual({
      pending: {
        role: "finance",
        reason: expect.stringContaining(result.questions[1].text),
      },
    });
    expect(result.pending).toContainEqual({
      path: "budget.available",
      role: "finance",
      reason: expect.stringContaining(result.questions[1].text),
      placed: true,
    });
  });

  it("records the need's answers instead of asking, as data of the need with no page", async () => {
    const { files, facts } = await extraction();
    const scope =
      "Limpieza de las quebradas de la comuna y de dos quebradas nuevas.";
    const need: Need = {
      previousTender: "2345-96-LR26",
      changes: [
        { dimension: "scope", value: scope },
        {
          dimension: "quantities",
          value: { p1: 90000, p2: 3300, p3: 42000, p4: 130, p9: 5 },
        },
        { dimension: "deadlines", value: 24 },
        { dimension: "budget", value: 520000000 },
      ],
    };
    const result = reconstruct({ need, facts }, files);
    const ficha = fichaOf(result.writes);

    expect(result.questions).toEqual([]);
    expect(result.pending).toEqual(amountsToConfirm);
    expect(ficha.requirement?.scope).toBe(scope);
    expect(quantities(ficha)).toEqual([90000, 3300, 42000, 130]);
    expect(ficha.general?.contract.durationMonths).toBe(24);
    expect(ficha.budget).toEqual({ available: 520000000 });
    expect(sourced(ficha, /scope|quantity|durationMonths/)).toEqual([]);
    expect(sourced(ficha, /items\.1\.unit/)).toEqual(["items.1.unit"]);
  });

  it("stores the amount the person confirms instead of its Pendiente, with the page it was quoted from as its reference", async () => {
    const { files, facts } = await extraction();
    const result = reconstruct(
      {
        need: {
          ...unchanged,
          confirmed: [
            {
              path: "previousTender.awardedAmount",
              value: 234900000,
              quote: "Confirmo el monto adjudicado de $234.900.000",
            },
          ],
        },
        facts,
      },
      files,
    );
    const ficha = fichaOf(result.writes);

    expect(ficha.previousTender?.awardedAmount).toBe(234900000);
    expect(ficha.sources?.["previousTender.awardedAmount"]).toEqual(
      facts.find((entry) => entry.path === "previousTender.awardedAmount")
        ?.citation,
    );
    expect(result.pending.map((entry) => entry.path)).toEqual([
      "previousTender.estimatedAmount",
      "previousTender.unitAmounts",
      "budget.available",
    ]);
  });

  it("accepts a need that confirms each amount of the previous tender once", () => {
    expect(
      needSchema.safeParse({
        ...unchanged,
        confirmed: [
          {
            path: "previousTender.estimatedAmount",
            value: 500000000,
            quote: "estimado $500.000.000",
          },
          {
            path: "previousTender.unitAmounts",
            value: 2301000,
            quote: "unitarios $2.301.000",
          },
        ],
      }).success,
    ).toBe(true);
  });

  it.each([
    [
      "a datum that is not an amount",
      [{ path: "previousTender.bidders", value: 10, quote: "10" }],
    ],
    [
      "an amount the new tender owns",
      [{ path: "budget.available", value: 10, quote: "$10" }],
    ],
    [
      "the same amount twice",
      [
        { path: "previousTender.awardedAmount", value: 10, quote: "$10" },
        { path: "previousTender.awardedAmount", value: 20, quote: "$20" },
      ],
    ],
    [
      "an amount without the buyer's words",
      [{ path: "previousTender.awardedAmount", value: 234892700 }],
    ],
  ])("refuses a need that confirms %s", (_, confirmed) => {
    expect(needSchema.safeParse({ ...unchanged, confirmed }).success).toBe(
      false,
    );
  });

  it("keeps each changed quantity the need does not answer as a Requirente Pendiente and asks for it", async () => {
    const { files, facts } = await extraction();
    const result = reconstruct(
      {
        need: {
          previousTender: "2345-96-LR26",
          changes: [{ dimension: "quantities", value: { p1: 1234 } }],
        },
        facts,
      },
      files,
    );
    const ficha = fichaOf(result.writes);
    const [question] = result.questions;

    expect(result.questions).toEqual([
      {
        dimension: "quantities",
        role: "requester",
        text: expect.stringContaining("p2, p3 y p4"),
      },
    ]);
    expect(quantities(ficha)).toEqual([
      1234,
      ...previous.items.slice(1).map(() => ({
        pending: {
          role: "requester",
          reason: expect.stringContaining(question.text),
        },
      })),
    ]);
    expect(sourced(ficha, /quantity/)).toEqual([]);
  });

  it("keeps the Requerimiento with its changed scope as a Requirente Pendiente while unanswered", async () => {
    const { files, facts } = await extraction();
    const result = reconstruct(
      {
        need: {
          previousTender: "2345-96-LR26",
          changes: [{ dimension: "scope" }],
        },
        facts,
      },
      files,
    );
    const ficha = fichaOf(result.writes);
    const [question] = result.questions;

    expect(result.questions.map(({ dimension }) => dimension)).toEqual([
      "scope",
    ]);
    expect(ficha.requirement).toEqual({
      ...previous.requirement,
      scope: {
        pending: {
          role: "requester",
          reason: expect.stringContaining(question.text),
        },
      },
    });
    expect(sourced(ficha, /^requirement\./)).toEqual([
      "requirement.objective",
      "requirement.exclusions.0",
      "requirement.exclusions.1",
    ]);
    expect(result.pending).toContainEqual({
      path: "requirement.scope",
      role: "requester",
      reason: expect.stringContaining(question.text),
      placed: true,
    });
  });

  it("keeps an unanswered scope as a Requirente Pendiente when no other datum of the Requerimiento is cited", async () => {
    const { files, facts } = await extraction();
    const result = reconstruct(
      {
        need: {
          previousTender: "2345-96-LR26",
          changes: [
            { dimension: "scope" },
            { dimension: "budget", value: 520000000 },
          ],
        },
        facts: facts.filter(
          (fact) => !/^requirement\.(objective|exclusions)/.test(fact.path),
        ),
      },
      files,
    );
    const ficha = fichaOf(result.writes);
    const [question] = result.questions;
    const asked = {
      role: "requester",
      reason: expect.stringContaining(question.text),
    };

    expect(result.withheld).not.toContain("requirement");
    expect(ficha.requirement?.scope).toEqual({ pending: asked });
    expect(result.pending).toContainEqual({
      path: "requirement.scope",
      ...asked,
      placed: true,
    });
    expect(result.pending.filter((entry) => !entry.placed)).toEqual([]);
    expect(
      publishIssues(
        { ...demoTender, requirement: undefined, ...ficha },
        new Date(DEMO_PUBLISHED_AT),
      ).map((issue) => issue.path),
    ).toContain("requirement.scope");
  });

  it("keeps each known Partida whose quantity stays open, even with no other cited datum", async () => {
    const { files, facts } = await extraction();
    const result = reconstruct(
      {
        need: {
          previousTender: "2345-96-LR26",
          changes: [{ dimension: "quantities", value: { p1: 1234 } }],
        },
        facts: facts.filter(
          (fact) =>
            !/^items\.3\.(description|unit|specifications)$/.test(fact.path),
        ),
      },
      files,
    );
    const ficha = fichaOf(result.writes);
    const [question] = result.questions;

    expect(question.text).toContain("p4");
    expect(ficha.items?.map((item) => item.id)).toEqual([
      "p1",
      "p2",
      "p3",
      "p4",
    ]);
    expect(ficha.items?.[3].quantity).toEqual({
      pending: {
        role: "requester",
        reason: expect.stringContaining(question.text),
      },
    });
  });

  it("asks about a cited quantity the schema refuses and keeps its Partida", async () => {
    const { files, facts } = await extraction();
    const said = "Cantidad de la Partida p1: 0 m2.";
    const anexos = files[2];
    const zero = {
      ...anexos,
      pages: anexos.pages.map((page) =>
        page.replace("Cantidad de la Partida p1: 85.000 m2.", said),
      ),
    };
    const [quantity] = facts.filter((fact) => fact.path === "items.0.quantity");
    const result = reconstruct(
      {
        need: unchanged,
        facts: replace(
          facts.filter(
            (fact) =>
              !/^items\.0\.(description|specifications)$/.test(fact.path),
          ),
          "items.0.quantity",
          { value: 0, citation: { ...quantity.citation, quote: said } },
        ),
      },
      [...files.slice(0, 2), zero, ...files.slice(3)],
    );
    const ficha = fichaOf(result.writes);

    expect(result.questions).toEqual([
      {
        dimension: "quantities",
        role: "requester",
        text: expect.stringContaining("p1"),
      },
    ]);
    expect(result.unverified).toContain("items.0.quantity");
    expect(ficha.items?.[0]).toMatchObject({
      id: "p1",
      quantity: {
        pending: {
          role: "requester",
          reason: expect.stringContaining(result.questions[0].text),
        },
      },
    });
  });

  it.each([
    ["an unchanged budget", [], "Finanzas"],
    [
      "a changed budget without its amount",
      [{ dimension: "budget" as const }],
      "¿Cuál es el presupuesto disponible?",
    ],
  ])(
    "leaves the presupuesto disponible to Finanzas after %s, never as an amount",
    async (_, changes, reason) => {
      const { files, facts } = await extraction();
      const result = reconstruct(
        { need: { previousTender: "2345-96-LR26", changes }, facts },
        files,
      );

      expect(fichaOf(result.writes).budget).toEqual({
        available: {
          pending: { role: "finance", reason: expect.stringContaining(reason) },
        },
      });
    },
  );

  it("uses no fact from the PDFs of another tender and names them", async () => {
    const { files, facts } = await extraction();
    const result = reconstruct(
      { need: { previousTender: "2345-97-LR26", changes: [] }, facts },
      files,
    );
    const ficha = fichaOf(result.writes);

    expect(result.conflicts).toEqual(
      files.map(({ name }) => ({
        name,
        codes: ["2345-96-LR26"],
        unreadable: false,
      })),
    );
    expect(result.unverified).toEqual(facts.map((fact) => fact.path));
    expect(ficha.sources).toEqual({});
    expect(ficha.previousTender?.code).toBe("2345-97-LR26");
    expect(ficha.previousTender?.awardedAmount).toMatchObject({
      pending: { role: "procurement" },
    });
  });

  describe("reading which tender a document is", () => {
    const awarded = "Monto adjudicado: $96.000.000 impuestos incluidos.";
    const read = (pages: string[]) => {
      const files = [{ id: "acta", name: "acta.pdf", pages }];

      return reconstruct(
        {
          need: unchanged,
          facts: [
            {
              path: "previousTender.awardedAmount",
              value: 96000000,
              citation: {
                attachmentId: "acta",
                page: pages.length,
                quote: awarded,
              },
            },
          ],
        },
        files,
      );
    };

    it.each([
      [
        "an identity marker after a mention of the registered code",
        [
          "Antecedente: la licitación 2345-96-LR26 fue declarada desierta.\nLicitación pública ID: «2345-97-LR26».",
          awarded,
        ],
        ["2345-96-LR26", "2345-97-LR26"],
      ],
      [
        "a número de licitación after a mention of the registered code",
        [
          "Se recompra lo de la licitación 2345-96-LR26.\nNº de licitación: 2345-97-LR26.\n" +
            awarded,
        ],
        ["2345-96-LR26", "2345-97-LR26"],
      ],
      [
        "two different identity markers",
        [
          "Licitación pública ID: «2345-96-LR26».\nID licitación: 2345-97-LR26.",
          awarded,
        ],
        ["2345-96-LR26", "2345-97-LR26"],
      ],
      [
        "two different codes and no identity marker",
        ["Licitaciones 2345-96-LR26 y 2345-97-LR26.\n" + awarded],
        ["2345-96-LR26", "2345-97-LR26"],
      ],
      [
        "its identity marker after a mention of another code",
        [
          "Antecedente: la licitación 2560-29-LP25 fue adjudicada.\nLicitación pública ID: «2345-96-LR26».",
          awarded,
        ],
        ["2345-96-LR26", "2560-29-LP25"],
      ],
    ])("refuses and names a document with %s", (_, pages, codes) => {
      const result = read(pages);

      expect(result.unverified).toEqual(["previousTender.awardedAmount"]);
      expect(result.conflicts).toEqual([
        { name: "acta.pdf", codes, unreadable: false },
      ]);
    });

    it.each([
      ["no tender code", [awarded], false],
      [
        "an identity marker without a well-formed code",
        ["Licitación pública ID: 2345-96.\n" + awarded],
        true,
      ],
    ])("refuses and names a document with %s", (_, pages, unreadable) => {
      const result = read(pages);

      expect(result.unverified).toEqual(["previousTender.awardedAmount"]);
      expect(result.conflicts).toEqual([
        { name: "acta.pdf", codes: [], unreadable },
      ]);
    });

    it.each([
      [
        "its identity marker and a labelled antecedent of another code",
        [
          "Licitación antecedente 1: «2560-29-LP25».\nLicitación pública ID: «2345-96-LR26».",
          awarded,
        ],
      ],
      [
        "only the registered code and no identity marker",
        ["Copia de la licitación 2345-96-LR26.\n" + awarded],
      ],
      [
        "its identity marker with the registered code in lower case",
        ["Licitación pública ID: 2345-96-lr26.\n" + awarded],
      ],
    ])("uses a document with %s", (_, pages) => {
      const result = read(pages);

      expect(result.unverified).toEqual([]);
      expect(result.conflicts).toEqual([]);
    });
  });

  it("keeps the facts of the PDFs that name the registered tender", async () => {
    const { files, facts } = await extraction();
    const [acta] = files.slice(3);
    const renamed = {
      ...acta,
      pages: acta.pages.map((page) =>
        page.replaceAll("2345-96-LR26", "2345-97-LR26"),
      ),
    };
    const result = reconstruct({ need: unchanged, facts }, [
      ...files.slice(0, 3),
      renamed,
    ]);
    const cited = (id: string) =>
      facts
        .filter((fact) => fact.citation.attachmentId === id)
        .map((fact) => fact.path);

    expect(result.conflicts).toEqual([
      { name: acta.name, codes: ["2345-97-LR26"], unreadable: false },
    ]);
    expect(result.unverified).toEqual(cited(acta.id));
    expect(Object.keys(fichaOf(result.writes).sources ?? {}).sort()).toEqual(
      facts
        .filter((fact) => fact.citation.attachmentId !== acta.id)
        .map((fact) => fact.path)
        .sort(),
    );
  });
});

describe("confirming an amount only with the buyer's own words", () => {
  const awarded = "previousTender.awardedAmount";
  const confirming = (value: number, quote: string): Need => ({
    ...unchanged,
    confirmed: [{ path: awarded, value, quote }],
  });

  it.each([
    [
      "the fragment as the buyer wrote it",
      ["Confirmo el monto adjudicado de $234.892.700, gracias."],
      234892700,
      "Confirmo el monto adjudicado de $234.892.700",
    ],
    [
      "a fragment the message breaks across lines",
      ["Confirmo el monto\nadjudicado de $234.892.700."],
      234892700,
      "Confirmo el monto adjudicado de $234.892.700",
    ],
    [
      "an amount written without thousands separators",
      ["Hola.", "El adjudicado es 234892700 pesos."],
      234892700,
      "adjudicado es 234892700",
    ],
    ...[
      ["Confirmo $500.000.000 impuestos incluidos.", "$500.000.000"],
      ["Confirmo $500.000.000 IVA incluido", "$500.000.000"],
      ["Confirmo 500.000.000 CLP", "500.000.000"],
      ["Confirmo CLP 500.000.000", "500.000.000"],
      ["Confirmo $ 500.000.000 pesos.", "Confirmo $ 500.000.000"],
      [
        "Confirmo: estimado $500.000.000, adjudicado $234.892.700 y unitarios $2.301.000.",
        "estimado $500.000.000",
      ],
    ].map(([said, quote]): [string, string[], number, string] => [
      "«" + said + "»",
      [said],
      500000000,
      quote,
    ]),
  ])("accepts %s", (_, said, value, quote) => {
    expect(confirmationIssues(confirming(value, quote), said)).toEqual([]);
  });

  it.each([
    [
      "a fragment no buyer message holds",
      [],
      234892700,
      "Confirmo el monto adjudicado de $234.892.700",
    ],
    [
      "a fragment of a message that states another amount",
      ["Confirmo el monto adjudicado de $230.000.000."],
      234892700,
      "Confirmo el monto adjudicado de $230.000.000",
    ],
    [
      "a fragment that cuts the buyer's amount",
      ["Confirmo el monto adjudicado de $234.892.700."],
      234892,
      "adjudicado de $234.892",
    ],
    [
      "a fragment that also states another amount",
      ["Confirmo: estimado $500.000.000, adjudicado $234.892.700."],
      234892700,
      "estimado $500.000.000, adjudicado $234.892.700",
    ],
    [
      "a fragment that states the amount in millions",
      ["Confirmo el adjudicado: 234,9 millones."],
      234900000,
      "234,9 millones",
    ],
    [
      "a fragment that states no amount",
      ["Confirmo el monto adjudicado."],
      234892700,
      "Confirmo el monto adjudicado",
    ],
  ])("refuses %s", (_, said, value, quote) => {
    expect(confirmationIssues(confirming(value, quote), said)).toEqual([
      { path: awarded, message: expect.any(String) },
    ]);
  });

  it.each([
    ["Confirmo $500 millones.", 500, "Confirmo $500 millones."],
    ["Confirmo $500 millones.", 500, "Confirmo $500"],
    ["Confirmo $500 millones.", 500000000, "Confirmo $500 millones"],
    ["Confirmo 500 mil pesos", 500, "Confirmo 500 mil pesos"],
    ["Confirmo $500 MILLÓN", 500, "Confirmo $500"],
    ["Confirmo $500 MM", 500, "Confirmo $500"],
    ["Confirmo $500 M$", 500, "Confirmo $500 M$"],
    ["Confirmo M $500", 500, "Confirmo M $500"],
    ["Confirmo M$500", 500, "$500"],
    ["Confirmo 500 UF", 500, "Confirmo 500 UF"],
    ["Confirmo 500 UTM", 500, "Confirmo 500 UTM"],
    ["Confirmo €500.000.000", 500000000, "Confirmo €500.000.000"],
    ["Confirmo US$500.000.000", 500000000, "$500.000.000"],
    ["Confirmo USD 500.000.000", 500000000, "500.000.000"],
    ["Confirmo 500.000.000 dólares", 500000000, "Confirmo 500.000.000"],
    ["Confirmo 500.000.000 pesos colombianos", 500000000, "500.000.000"],
    ["Montos en miles. Confirmo $500.000", 500000, "Confirmo $500.000"],
    ["Confirmo 500 y 300 dólares", 500, "Confirmo 500"],
  ])(
    "refuses «%s» as %d pesos and asks for every digit of the amount",
    (said, value, quote) => {
      expect(confirmationIssues(confirming(value, quote), [said])).toEqual([
        {
          path: awarded,
          message: expect.stringContaining("«Confirmo $500.000.000»"),
        },
      ]);
    },
  );
});

describe("refusing an amount the buyer negates, conditions or asks about", () => {
  const awarded = "previousTender.awardedAmount";
  const confirming = (value: number, quote: string): Need => ({
    ...unchanged,
    confirmed: [{ path: awarded, value, quote }],
  });
  const refused = [
    { path: awarded, message: expect.stringContaining("no lo afirma") },
  ];
  const all =
    "No confirmo los montos: estimado $500.000.000, adjudicado $234.892.700 y unitarios $2.301.000.";

  it.each([
    ["a negated list", all, 234892700, "adjudicado $234.892.700"],
    [
      "the negated list's first amount",
      all,
      500000000,
      "No confirmo los montos: estimado $500.000.000",
    ],
    [
      "a delayed confirmation",
      "Todavía no confirmo $234.892.700.",
      234892700,
      "$234.892.700",
    ],
    ["a denial", "Nunca dije $234.892.700.", 234892700, "$234.892.700"],
    [
      "a rejection",
      "Rechazo el adjudicado $234.892.700.",
      234892700,
      "adjudicado $234.892.700",
    ],
    [
      "a correction",
      "Es incorrecto el adjudicado $234.892.700.",
      234892700,
      "adjudicado $234.892.700",
    ],
    [
      "an exclusion",
      "Confirmo todos los montos excepto el adjudicado $234.892.700.",
      234892700,
      "adjudicado $234.892.700",
    ],
    [
      "the second amount of a contrast",
      "Confirmo el estimado $500.000.000, pero no el adjudicado $234.892.700.",
      234892700,
      "adjudicado $234.892.700",
    ],
    [
      "a later retraction",
      "Confirmo $234.892.700. Mejor no, no confirmo $234.892.700.",
      234892700,
      "Confirmo $234.892.700",
    ],
  ])("refuses %s", (_, said, value, quote) => {
    expect(confirmationIssues(confirming(value, quote), [said])).toEqual(
      refused,
    );
  });

  it.each([
    ["a question", "¿Confirmo $234.892.700?"],
    ["a belief", "Creo que el adjudicado es $234.892.700."],
    ["a guess", "Tal vez $234.892.700."],
    ["a condition", "Si Finanzas lo aprueba, confirmo $234.892.700."],
    ["a doubt", "Confirmo $234.892.700, aunque no estoy segura."],
    ["a pending check", "Queda por confirmar el adjudicado $234.892.700."],
    ["a conditional verb", "Confirmaría $234.892.700."],
    [
      "KAI's own request pasted back",
      "Confirma el monto: el PDF dice «Monto adjudicado: $234.892.700» en la página 1.",
    ],
  ])("refuses %s as ambiguous", (_, said) => {
    expect(
      confirmationIssues(confirming(234892700, "$234.892.700"), [said]),
    ).toEqual(refused);
  });

  it.each([
    [
      "the affirmed amount of a contrast",
      "Confirmo el estimado $500.000.000, pero no el adjudicado $234.892.700.",
      500000000,
      "estimado $500.000.000",
    ],
    [
      "the amount affirmed after a refusal",
      "No confirmo el estimado $500.000.000, pero sí el adjudicado $234.892.700.",
      234892700,
      "adjudicado $234.892.700",
    ],
    [
      "an accented yes",
      "Sí, confirmo $234.892.700.",
      234892700,
      "$234.892.700",
    ],
    [
      "an unaccented yes",
      "Si, confirmo $234.892.700.",
      234892700,
      "$234.892.700",
    ],
    [
      "a later sentence after a refusal",
      "No. Confirmo $234.892.700.",
      234892700,
      "Confirmo $234.892.700",
    ],
    [
      "a confirmed list",
      all.slice(3).replace("confirmo", "Confirmo"),
      234892700,
      "adjudicado $234.892.700",
    ],
  ])("accepts %s", (_, said, value, quote) => {
    expect(confirmationIssues(confirming(value, quote), [said])).toEqual([]);
  });
});

describe("deriving the Ficha amounts from the confirmed ones", () => {
  const ficha = (estimatedAmount: number): TenderDocument => ({
    previousTender: {
      ...previous.previousTender,
      estimatedAmount,
      awardedAmount: toConfirmAmount,
    },
  });
  const toConfirmAmount = {
    pending: { role: "procurement" as const, reason: "Confirma el monto." },
  };
  const confirming = (value: number): Need => ({
    ...unchanged,
    confirmed: [
      {
        path: "previousTender.estimatedAmount",
        value,
        quote: "$" + value.toLocaleString("es-CL"),
      },
    ],
  });
  const unitAmount = {
    path: "previousTender.unitAmounts",
    message:
      "Dato pendiente: procurement. Abastecimiento no confirmó el monto.",
  };

  it("counts an amount as confirmed only while the Ficha holds the confirmed value", () => {
    expect(confirmedAmounts(ficha(500000000), confirming(500000000))).toEqual([
      "previousTender.estimatedAmount",
    ]);
    expect(confirmedAmounts(ficha(500000000), confirming(510000000))).toEqual(
      [],
    );
    expect(confirmedAmounts(ficha(500000000), null)).toEqual([]);
  });

  it("blocks publishing each Ficha amount that differs from its confirmation or has none, for Abastecimiento", () => {
    expect(unconfirmedAmounts(ficha(500000000), confirming(500000000))).toEqual(
      [unitAmount],
    );
    expect(unconfirmedAmounts(ficha(500000000), confirming(510000000))).toEqual(
      [
        {
          path: "previousTender.estimatedAmount",
          message:
            "Dato pendiente: procurement. El monto difiere del que confirmó Abastecimiento.",
        },
        unitAmount,
      ],
    );
    expect(unconfirmedAmounts(ficha(500000000), unchanged)).toEqual([
      {
        path: "previousTender.estimatedAmount",
        message:
          "Dato pendiente: procurement. Abastecimiento no confirmó el monto.",
      },
      unitAmount,
    ]);
    expect(unconfirmedAmounts({}, confirming(500000000))).toEqual([]);
  });

  it("leaves the amounts of a Licitación without a registered need as the person wrote them", () => {
    expect(unconfirmedAmounts(ficha(500000000), null)).toEqual([]);
  });
});

describe("registering a need over a reconstructed Ficha", () => {
  const ficha: TenderDocument = {
    requirement: previous.requirement,
    previousTender: previous.previousTender,
    general: previous.general,
    items: previous.items,
    sources: {
      "previousTender.awardedAmount": {
        attachmentId: "acta",
        page: 1,
        quote: "Monto adjudicado: $234.892.700 impuestos incluidos.",
      },
    },
    budget: { available: 1 },
    costing: demoTender.costing,
  };
  const current = { status: "draft" as const, need: unchanged, data: ficha };

  it("drops every part the reconstruction owns when the code changes", () => {
    expect(
      withNeed(current, { previousTender: "2345-97-LR26", changes: [] }),
    ).toEqual({ costing: demoTender.costing });
  });

  it("keeps the Ficha when only the changes of the same code differ", () => {
    expect(
      withNeed(current, { ...unchanged, changes: [{ dimension: "scope" }] }),
    ).toEqual(ficha);
  });

  it("stores a stated contract length at once, drops only its PDF page and keeps every other datum", () => {
    const page = { attachmentId: "bases", page: 3, quote: "12 meses" };
    const cited = {
      ...ficha,
      sources: { ...ficha.sources, "general.contract.durationMonths": page },
    };
    const data = withNeed(
      { ...current, data: cited },
      { ...unchanged, changes: [{ dimension: "deadlines", value: 18 }] },
    );

    expect(data).toEqual({
      ...ficha,
      general: {
        ...ficha.general,
        contract: { ...ficha.general?.contract, durationMonths: 18 },
      },
    });
    expect(
      awaitingRebuild(data, {
        ...unchanged,
        changes: [{ dimension: "deadlines", value: 18 }],
      }),
    ).toEqual([]);
  });

  it("leaves the contract length alone when the person gives no new value", () => {
    expect(
      withNeed(current, {
        ...unchanged,
        changes: [{ dimension: "deadlines" }],
      }),
    ).toEqual(ficha);
  });

  it("refuses a stated contract length on a published Licitación", () => {
    expect(() =>
      withNeed(
        { ...current, status: "published" },
        { ...unchanged, changes: [{ dimension: "deadlines", value: 18 }] },
      ),
    ).toThrow("publicada");
  });

  it("applies a corrected confirmation to the Ficha amount at once, keeping its page", () => {
    const confirming = (value: number): Need => ({
      ...unchanged,
      confirmed: [
        {
          path: "previousTender.awardedAmount",
          value,
          quote: "$" + value.toLocaleString("es-CL"),
        },
      ],
    });
    const data = withNeed(
      { ...current, need: confirming(234892700) },
      confirming(230000000),
    );

    expect(data).toEqual({
      ...ficha,
      previousTender: { ...ficha.previousTender, awardedAmount: 230000000 },
    });
    expect(confirmedAmounts(data, confirming(230000000))).toEqual([
      "previousTender.awardedAmount",
    ]);
  });

  it("confirms an amount the Ficha holds as a Pendiente", () => {
    const toConfirmAmount = {
      pending: { role: "procurement" as const, reason: "Confirma el monto." },
    };

    expect(
      withNeed(
        {
          ...current,
          data: {
            ...ficha,
            previousTender: {
              ...previous.previousTender,
              estimatedAmount: toConfirmAmount,
            },
          },
        },
        {
          ...unchanged,
          confirmed: [
            {
              path: "previousTender.estimatedAmount",
              value: 510000000,
              quote: "$510.000.000",
            },
          ],
        },
      ).previousTender?.estimatedAmount,
    ).toBe(510000000);
  });

  it("turns an amount whose confirmation the need drops into an Abastecimiento Pendiente", () => {
    const data = withNeed(
      {
        ...current,
        need: {
          ...unchanged,
          confirmed: [
            {
              path: "previousTender.awardedAmount",
              value: 234892700,
              quote: "$234.892.700",
            },
          ],
        },
      },
      unchanged,
    );

    expect(data.previousTender?.awardedAmount).toEqual({
      pending: { role: "procurement", reason: expect.any(String) },
    });
    expect(data.sources).toEqual(ficha.sources);
  });

  it("leaves a confirmation for the next reconstruction when no previous tender is stored", () => {
    const withoutPrevious = withoutParts(draft(ficha), "history-analyst", [
      "previousTender",
    ]);

    expect(
      withNeed(
        { ...current, data: withoutPrevious },
        {
          ...unchanged,
          confirmed: [
            {
              path: "previousTender.awardedAmount",
              value: 234892700,
              quote: "$234.892.700",
            },
          ],
        },
      ),
    ).toEqual(withoutPrevious);
  });

  it("refuses a published tender", () => {
    expect(() =>
      withNeed(
        { ...current, status: "published" },
        { previousTender: "2345-97-LR26", changes: [] },
      ),
    ).toThrow(Rejected);
  });
});

describe("removing a history part the reconstruction withholds", () => {
  const data: TenderDocument = {
    general: previous.general,
    budget: { available: 1 },
  };
  const status = (run: () => unknown) => {
    try {
      run();
    } catch (error) {
      return error instanceof Rejected ? error.status : error;
    }
  };

  it("removes only the withheld part of a draft", () => {
    expect(withoutParts(draft(data), "history-analyst", ["general"])).toEqual({
      budget: { available: 1 },
    });
  });

  it("refuses a writer outside the part's scope and a published tender", () => {
    expect(
      status(() => withoutParts(draft(data), "budget-estimator", ["general"])),
    ).toBe(403);
    expect(
      status(() =>
        withoutParts({ status: "published", data }, "history-analyst", [
          "general",
        ]),
      ),
    ).toBe(409);
  });
});
