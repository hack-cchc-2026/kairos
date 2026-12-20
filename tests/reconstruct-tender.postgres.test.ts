import { confirmDemoBudget } from "./confirm-budget";
import "dotenv/config";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  readStatedFacts,
  reconstructTender,
} from "../src/profile/kai/history-analyst";
import { readTender, registerNeed } from "../src/profile/kai/tender";
import {
  noPaidCalls,
  type Caller,
  type ToolContext,
} from "../src/profile/schemas";
import { user } from "../src/server/auth-schema";
import { db } from "../src/server/db";
import { conversations, tenders } from "../src/server/schema";
import { admit, complete } from "../src/server/store";
import {
  editReview,
  readConversationTender,
  publishTender,
  readFicha,
  readPublishedTender,
  writeConversationTender,
  writeTenderPart,
} from "../src/server/tender-store";
import type { DocumentText } from "../src/shared/contracts";
import { demoTender } from "../src/tenders/demo";
import { citedData, previous } from "../src/tenders/demo-previous";
import { reconstruct, type Fact, type Need } from "../src/tenders/history";
import { tenderWrite } from "../src/tenders/schema";
import { readPreviousTender } from "./previous-tender";
import { rebuiltPrevious } from "./rebuilt";

const buyer = {
  id: crypto.randomUUID(),
  name: "Abastecimiento de prueba",
  email: crypto.randomUUID() + "@example.invalid",
  role: "buyer" as const,
};

const kai: Caller = { agent: "kai", subagent: null };
const analyst: Caller = { agent: "kai", subagent: "history-analyst" };

const unchanged: Need = { previousTender: "2345-96-LR26", changes: [] };

beforeAll(async () => {
  await db.insert(user).values(buyer);
});

afterAll(() => db.$client.end());

async function turn(conversationId: string, said: string, replied: string) {
  const admitted = await admit(
    conversationId,
    {
      requestId: crypto.randomUUID(),
      inputHash: crypto.randomUUID(),
      text: said,
      model: "demo",
      timeoutMs: 60000,
    },
    [],
  );

  if (admitted.duplicate) throw new Error("Turno repetido.");

  await complete(admitted.message, {
    text: replied,
    usage: { input: 0, output: 0 },
    costUsd: 0,
    sources: [],
    base: admitted.artifact,
  });
}

async function recompra(attached?: DocumentText[]) {
  const [row] = await db
    .insert(conversations)
    .values({ userId: buyer.id })
    .returning({ id: conversations.id });
  const chat = { id: row.id, ownerId: buyer.id };
  const files =
    attached ??
    (await readPreviousTender()).map((file) => ({
      ...file,
      id: crypto.randomUUID(),
    }));
  const context = (caller: Caller, attached: DocumentText[]): ToolContext => ({
    signal: AbortSignal.timeout(10000),
    caller,
    conversation: chat,
    files: attached,
    paid: noPaidCalls,
  });
  const facts = citedData(files.map((file) => file.id));

  return {
    chat,
    files,
    facts,
    say: (said: string, replied = "Anotado.") => turn(chat.id, said, replied),
    register: (need: Need) => registerNeed.run(need, context(kai, files)),
    reconstruct: (sent: Fact[] = facts) =>
      reconstructTender.run({ facts: sent }, context(analyst, files)),
    stored: async () => {
      const { tender } = await readTender.run({}, context(kai, files));

      return tender?.data;
    },
    need: async () =>
      (await readTender.run({}, context(kai, files))).tender?.need,
  };
}

describe("reconstructing the previous tender again", () => {
  it("replaces a datum the need reopens with its Pendiente, without the old value or citation", async () => {
    const chat = await recompra();

    await chat.register(unchanged);
    await chat.reconstruct();
    await chat.register({ ...unchanged, changes: [{ dimension: "scope" }] });
    await chat.reconstruct();

    const data = await chat.stored();

    expect(data?.requirement).toEqual({
      ...previous.requirement,
      scope: {
        pending: { role: "requester", reason: expect.any(String) },
      },
    });
    expect(data?.sources?.["requirement.scope"]).toBeUndefined();
    expect(data?.sources?.["requirement.objective"]).toBeDefined();
  });

  it("stores the presupuesto disponible only from the person's answer, otherwise for Finanzas", async () => {
    const chat = await recompra();
    const forFinance = {
      available: { pending: { role: "finance", reason: expect.any(String) } },
    };

    await chat.register(unchanged);
    await chat.reconstruct();
    expect((await chat.stored())?.budget).toEqual(forFinance);

    await chat.register({
      ...unchanged,
      changes: [{ dimension: "budget", value: 1234 }],
    });
    await chat.reconstruct();
    expect((await chat.stored())?.budget).toEqual({ available: 1234 });

    await chat.register({ ...unchanged, changes: [{ dimension: "budget" }] });
    await chat.reconstruct();
    expect((await chat.stored())?.budget).toEqual(forFinance);
  });

  it("drops every part of the old reconstruction when the registered code changes, even before any fact of the new code", async () => {
    const chat = await recompra();

    await chat.register(unchanged);
    await chat.reconstruct();
    await chat.register({ previousTender: "2345-97-LR26", changes: [] });

    expect(await chat.stored()).toEqual({});
  });

  it("keeps the reconstruction when the need changes but the code does not", async () => {
    const chat = await recompra();

    await chat.register(unchanged);
    await chat.reconstruct();
    await chat.register({ ...unchanged, changes: [{ dimension: "scope" }] });

    const data = await chat.stored();

    expect(data?.previousTender).toEqual(rebuiltPrevious);
    expect(data?.sources?.["previousTender.awardedAmount"]).toBeDefined();
  });

  it("removes a part it can no longer place, with its citations, instead of keeping the old one", async () => {
    const chat = await recompra();

    await chat.register(unchanged);
    await chat.reconstruct();

    const report = await chat.reconstruct(
      chat.facts.filter(
        (fact) =>
          fact.path !== "general.description" &&
          !fact.path.startsWith("items."),
      ),
    );
    const data = await chat.stored();

    expect(data?.general).toBeUndefined();
    expect(data?.items).toBeUndefined();
    expect(data?.previousTender).toEqual(rebuiltPrevious);
    expect(
      Object.keys(data?.sources ?? {}).filter((path) =>
        /^(general|items)\./.test(path),
      ),
    ).toEqual([]);
    expect(report).toMatchObject({
      pending: expect.arrayContaining([
        expect.objectContaining({ path: "general.description", placed: false }),
        expect.objectContaining({ path: "items", placed: false }),
      ]),
    });
  });
});

const citing = (
  pdf: DocumentText,
  path: string,
  value: Fact["value"],
  quote: string,
  page = 1,
): Fact => ({
  path,
  value,
  citation: { attachmentId: pdf.id, page, quote },
});

describe("reading which tender a document is", () => {
  const awarded = "Monto adjudicado: $96.000.000 impuestos incluidos.";

  it.each([
    [
      "two codes in one identity declaration",
      "Licitación pública ID: «2345-96-LR26» y «2345-97-LR26».",
      ["2345-96-LR26", "2345-97-LR26"],
      false,
    ],
    [
      "a lower-case declared code after a mention of the registered code",
      "Se recompra lo de la licitación 2345-96-LR26.\nLicitación pública ID: «2345-97-lr26».",
      ["2345-96-LR26", "2345-97-LR26"],
      false,
    ],
    [
      "an unreadable declared code after a mention of the registered code",
      "Se recompra lo de la licitación 2345-96-LR26.\nLicitación pública ID: «2345‐97‐LR26».",
      ["2345-96-LR26", "2345-97-LR26"],
      true,
    ],
  ])(
    "uses no fact of a document with %s and names it",
    async (_, identity, codes, unreadable) => {
      const pdf = {
        id: crypto.randomUUID(),
        name: "acta.pdf",
        pages: [identity + "\n" + awarded],
      };
      const path = "previousTender.awardedAmount";
      const chat = await recompra([pdf]);

      await chat.register(unchanged);

      const report = await chat.reconstruct([
        citing(pdf, path, 96000000, awarded),
      ]);
      const data = await chat.stored();

      expect(report).toMatchObject({
        unverified: [path],
        conflicts: [{ name: "acta.pdf", codes, unreadable }],
      });
      expect(data?.previousTender?.awardedAmount).toEqual({
        pending: { role: "procurement", reason: expect.any(String) },
      });
      expect(data?.sources?.[path]).toBeUndefined();
    },
  );

  it.each([
    "Licitación pública ID: «2345-96-LR26» y «2345-97».",
    "Licitación pública ID: «2345-96-LR26» y 2345.",
    "Licitación pública ID: 2345, antes 2345-96-LR26.",
    "Licitación pública ID: «2345-96-LR26» y 2345-97-.",
  ])(
    "uses no fact of a document that declares “%s” and names it as unreadable",
    async (identity) => {
      const pdf = {
        id: crypto.randomUUID(),
        name: "acta.pdf",
        pages: [identity + "\nMonto adjudicado: $5.000."],
      };
      const path = "previousTender.awardedAmount";
      const chat = await recompra([pdf]);

      await chat.register(unchanged);

      const report = await chat.reconstruct([
        citing(pdf, path, 5000, "Monto adjudicado: $5.000."),
      ]);
      const data = await chat.stored();

      expect(report).toMatchObject({
        unverified: [path],
        conflicts: [
          {
            name: "acta.pdf",
            codes: ["2345-96-LR26"],
            unreadable: true,
          },
        ],
      });
      expect(data?.previousTender?.awardedAmount).toEqual({
        pending: { role: "procurement", reason: expect.any(String) },
      });
      expect(data?.sources?.[path]).toBeUndefined();
    },
  );
});

describe("reading every tender code a document states", () => {
  const read = async (page: string) => {
    const pdf = { id: crypto.randomUUID(), name: "acta.pdf", pages: [page] };
    const path = "previousTender.awardedAmount";
    const chat = await recompra([pdf]);

    await chat.register(unchanged);

    const report = await chat.reconstruct([
      citing(pdf, path, 5000, "Monto adjudicado: $5.000."),
    ]);

    return { report, data: await chat.stored(), path };
  };

  it.each([
    [
      "Licitación pública ID: «2345-96-LR26» y Nro. 2345-97-LR26.\nMonto adjudicado: $5.000.",
      ["2345-96-LR26", "2345-97-LR26"],
      false,
    ],
    [
      "Licitación pública ID: «2345-96-LR26» y «Ref. 2345-97-LR26».\nMonto adjudicado: $5.000.",
      ["2345-96-LR26", "2345-97-LR26"],
      true,
    ],
    [
      "Licitación pública ID: «2345-96-LR26».\nMonto adjudicado: $5.000.\n\nVer también licitación 2345-97-LR26.",
      ["2345-96-LR26", "2345-97-LR26"],
      false,
    ],
    [
      "Licitación pública ID: «2345-96-LR26».\nMonto adjudicado: $5.000.\nVer también licitación 2345‐97‐lr26.",
      ["2345-96-LR26", "2345-97-LR26"],
      false,
    ],
    [
      "Licitación pública ID: «2345-96-LR26».\nMonto adjudicado: $5.000.\nVer también licitación 2345-97-\nLR26.",
      ["2345-96-LR26", "2345-97-LR26"],
      false,
    ],
    [
      "Antecedente: la licitación 2560-29-LP25 fue adjudicada.\nLicitación pública ID: «2345-96-LR26».\nMonto adjudicado: $5.000.",
      ["2345-96-LR26", "2560-29-LP25"],
      false,
    ],
    [
      "Licitación pública ID: «2345-96-LR26» y N°. 2345-97.\nMonto adjudicado: $5.000.",
      ["2345-96-LR26"],
      true,
    ],
    [
      "Licitación pública ID: «2345-96-LR26», Núm. 2345.\nMonto adjudicado: $5.000.",
      ["2345-96-LR26"],
      true,
    ],
    [
      "Licitación pública ID: «2345-96-LR26», según el Art. 12.\nMonto adjudicado: $5.000.",
      ["2345-96-LR26"],
      true,
    ],
  ])(
    "uses no fact of “%s” and names its codes",
    async (page, codes, unreadable) => {
      const { report, data, path } = await read(page);

      expect(report).toMatchObject({
        unverified: [path],
        conflicts: [{ name: "acta.pdf", codes, unreadable }],
      });
      expect(data?.previousTender?.awardedAmount).toEqual({
        pending: { role: "procurement", reason: expect.any(String) },
      });
      expect(data?.sources?.[path]).toBeUndefined();
    },
  );

  it("uses the facts of a page that names only the registered code", async () => {
    const { report, data } = await read(
      "Licitación pública ID: «2345-96-LR26».\nVer licitación 2345-96-lr26.\nMonto adjudicado: $5.000.",
    );

    expect(report).toMatchObject({ unverified: [], conflicts: [] });
    expect(data?.previousTender?.awardedAmount).toMatchObject({
      pending: {
        reason: expect.stringContaining("«Monto adjudicado: $5.000.»"),
      },
    });
    expect(data?.sources?.["previousTender.awardedAmount"]).toBeDefined();
  });
});

describe("certifying no datum of the registered tender from a page that names another tender", () => {
  const identity = "Licitación pública ID: «2345-96-LR26».\n";

  it.each([
    [
      "the award date below a list of antecedents",
      "Antecedentes de contrataciones anteriores.\nLicitación antecedente 1: «2345-97-LR26».\nFecha de adjudicación: 23-10-2026.",
      "awardedOn",
      "2026-10-23",
      "Fecha de adjudicación: 23-10-2026.",
      "2345-97-LR26",
      [],
    ],
    [
      "the award date under a heading of earlier contracts",
      "Antecedentes de contrataciones anteriores.\nFecha de adjudicación: 23-10-2026.",
      "awardedOn",
      "2026-10-23",
      "Fecha de adjudicación: 23-10-2026.",
      "contrataciones anteriores",
      [],
    ],
    [
      "the award date next to an antecedent",
      "Licitación antecedente 1: «2560-29-LP25».\nFecha de adjudicación: 23-10-2026.",
      "awardedOn",
      "2026-10-23",
      "Fecha de adjudicación: 23-10-2026.",
      "2560-29-LP25",
      [],
    ],
    [
      "the award date after “Ver licitación 2345-97-LR26”",
      "Ver licitación 2345-97-LR26.\nFecha de adjudicación: 23-10-2026.",
      "awardedOn",
      "2026-10-23",
      "Fecha de adjudicación: 23-10-2026.",
      "",
      [{ name: "acta.pdf", codes: ["2345-96-LR26", "2345-97-LR26"] }],
    ],
  ] as const)(
    "leaves %s as a Pendiente",
    async (_, page, field, value, quote, named, conflicts) => {
      const pdf = {
        id: crypto.randomUUID(),
        name: "acta.pdf",
        pages: [identity + page],
      };
      const path = "previousTender." + field;
      const chat = await recompra([pdf]);

      await chat.register(unchanged);

      const report = await chat.reconstruct([citing(pdf, path, value, quote)]);
      const data = await chat.stored();
      const pending = {
        role: "procurement",
        reason: expect.stringContaining(named),
      };

      expect(report).toMatchObject({
        unverified: [path],
        conflicts,
        pending: expect.arrayContaining([{ path, ...pending, placed: true }]),
      });
      expect(data?.previousTender?.[field]).toEqual({ pending });
      expect(data?.sources?.[path]).toBeUndefined();
    },
  );

  it("still reads the antecedent itself from its page", async () => {
    const code = "Licitación antecedente 1: «2560-29-LP25».";
    const outcome = "Resultado de la licitación antecedente 1: adjudicada.";
    const pdf = {
      id: crypto.randomUUID(),
      name: "bases.pdf",
      pages: [identity + code + "\n" + outcome],
    };
    const chat = await recompra([pdf]);

    await chat.register(unchanged);

    const report = await chat.reconstruct([
      citing(pdf, "previousTender.background.0.code", "2560-29-LP25", code),
      citing(pdf, "previousTender.background.0.outcome", "awarded", outcome),
    ]);
    const data = await chat.stored();

    expect(report).toMatchObject({ unverified: [], conflicts: [] });
    expect(data?.previousTender?.background).toEqual([
      { code: "2560-29-LP25", outcome: "awarded" },
    ]);
  });
});

describe("certifying a datum only from what its page states", () => {
  const pdfOf = (page: string): DocumentText => ({
    id: crypto.randomUUID(),
    name: "acta.pdf",
    pages: ["Licitación pública ID: «2345-96-LR26».\n" + page],
  });

  it.each([
    [
      "awardedOn",
      "2026-10-23",
      "Licitación declarada desierta, fecha de adjudicación: 23-10-2026.",
      "fecha de adjudicación: 23-10-2026.",
    ],
    [
      "publishedOn",
      "2026-07-23",
      "No se determinó la fecha de publicación: 23-07-2026.",
      "fecha de publicación: 23-07-2026.",
    ],
  ] as const)(
    "leaves %s as a Pendiente when its page sentence holds a negation the quote leaves out",
    async (field, value, page, quote) => {
      const pdf = pdfOf(page);
      const path = "previousTender." + field;
      const chat = await recompra([pdf]);

      await chat.register(unchanged);

      const report = await chat.reconstruct([citing(pdf, path, value, quote)]);
      const data = await chat.stored();

      expect(report).toMatchObject({ unverified: [path] });
      expect(data?.previousTender?.[field]).toEqual({
        pending: { role: "procurement", reason: expect.any(String) },
      });
      expect(data?.sources?.[path]).toBeUndefined();
    },
  );
});

describe("certifying no amount of a PDF: Abastecimiento confirms each one from its page", () => {
  const identity = "Licitación pública ID: «2345-96-LR26».\n";
  const award = "Monto adjudicado: $234.892.700.";
  const path = "previousTender.awardedAmount";

  const rebuild = async (pages: readonly string[], page: number) => {
    const pdf = {
      id: crypto.randomUUID(),
      name: "Acta de adjudicación.pdf",
      pages: [...pages],
    };
    const chat = await recompra([pdf]);

    await chat.register(unchanged);

    const report = await chat.reconstruct([
      citing(pdf, path, 234892700, award, page),
    ]);

    return { pdf, report, data: await chat.stored() };
  };

  it.each([
    [
      "“Cuadro de adjudicación (M.M. $).” on page 1 and the award on page 2",
      [identity + "Cuadro de adjudicación (M.M. $).", award],
      2,
    ],
    [
      "“Moneda del cuadro: pesos de Colombia.” above the award",
      [identity + "Moneda del cuadro: pesos de Colombia.\n" + award],
      1,
    ],
    [
      "“Resumen del contrato actualmente vigente.” above the award",
      [identity + "Resumen del contrato actualmente vigente.\n" + award],
      1,
    ],
    ["nothing but the award", [identity + award], 1],
  ] as const)(
    "stores no awarded amount from a document with %s, only an Abastecimiento Pendiente that quotes it with its page",
    async (_, pages, page) => {
      const { pdf, report, data } = await rebuild(pages, page);
      const pending = {
        role: "procurement",
        reason:
          "Confirma el monto: el PDF «Acta de adjudicación.pdf» dice «Monto adjudicado: $234.892.700.» en la página " +
          page +
          ".",
      };

      expect(data?.previousTender?.awardedAmount).toEqual({ pending });
      expect(data?.sources?.[path]).toEqual({
        attachmentId: pdf.id,
        page,
        quote: award,
      });
      expect(report).toMatchObject({
        unverified: [],
        conflicts: [],
        pending: expect.arrayContaining([{ path, ...pending, placed: true }]),
      });
    },
  );

  it("keeps every other datum of that document cited", async () => {
    const said = "Fecha de adjudicación: 23-10-2026.";
    const pdf = {
      id: crypto.randomUUID(),
      name: "acta.pdf",
      pages: [identity + "Cuadro de adjudicación (M.M. $).\n" + said, award],
    };
    const chat = await recompra([pdf]);

    await chat.register(unchanged);

    const report = await chat.reconstruct([
      citing(pdf, "previousTender.awardedOn", "2026-10-23", said),
      citing(pdf, path, 234892700, award, 2),
    ]);
    const data = await chat.stored();

    expect(report).toMatchObject({ unverified: [] });
    expect(data?.previousTender?.awardedOn).toBe("2026-10-23");
    expect(data?.sources?.["previousTender.awardedOn"]).toEqual({
      attachmentId: pdf.id,
      page: 1,
      quote: said,
    });
    expect(data?.previousTender?.awardedAmount).toMatchObject({
      pending: { role: "procurement" },
    });
  });
});

describe("confirming the amounts the PDFs quote", () => {
  const amounts = [
    "previousTender.estimatedAmount",
    "previousTender.awardedAmount",
    "previousTender.unitAmounts",
  ];
  const confirmedAll =
    "Confirmo los montos: estimado $500.000.000, adjudicado $234.892.700 y unitarios $2.301.000.";
  const confirmations = [
    {
      path: "previousTender.estimatedAmount",
      value: 500000000,
      quote: "estimado $500.000.000",
    },
    {
      path: "previousTender.awardedAmount",
      value: 234892700,
      quote: "adjudicado $234.892.700",
    },
    {
      path: "previousTender.unitAmounts",
      value: 2301000,
      quote: "unitarios $2.301.000",
    },
  ];
  const withBudget: Need = {
    ...unchanged,
    changes: [{ dimension: "budget", value: 480000000 }],
  };

  const rebuilt = async () => {
    const recompraOf = await recompra(
      (await readPreviousTender()).map((file) => ({
        ...file,
        id: crypto.randomUUID(),
      })),
    );
    const { tenderId } = await recompraOf
      .register(withBudget)
      .then((result) => ("tenderId" in result ? result : { tenderId: "" }));
    const owned = { id: tenderId, ownerId: buyer.id };

    await recompraOf.reconstruct();

    for (const part of [
      "costing",
      "procedure",
      "schedule",
      "requisites",
      "criteria",
      "bases",
      "annexes",
      "technicalOffer",
    ] as const)
      await writeTenderPart({
        ...owned,
        writer: "user",
        write: tenderWrite.parse({ part, value: demoTender[part] }),
      });

    await confirmDemoBudget(owned);
    const blockers = () =>
      publishTender({ ...owned, actor: "kai" }).then(
        () => [],
        (error: { issues?: { path: string }[] }) =>
          (error.issues ?? []).map((issue) => issue.path).sort(),
      );

    return { ...recompraOf, tenderId, blockers };
  };

  it("stores each amount the person confirms as the person's, keeps its PDF page and lets the Licitación be published for Bob", async () => {
    const recompraOf = await rebuilt();

    expect(await recompraOf.blockers()).toEqual([...amounts].sort());

    await recompraOf.say(confirmedAll);
    await recompraOf.register({ ...withBudget, confirmed: confirmations });

    const report = await recompraOf.reconstruct();
    const data = await recompraOf.stored();
    const quoted = (path: string) =>
      recompraOf.facts.find((fact) => fact.path === path)?.citation;

    expect(report).toMatchObject({ unverified: [] });
    expect(
      "pending" in report &&
        report.pending.filter((entry) => amounts.includes(entry.path)),
    ).toEqual([]);
    expect(data?.previousTender).toMatchObject({
      estimatedAmount: 500000000,
      awardedAmount: 234892700,
      unitAmounts: 2301000,
    });

    for (const path of amounts)
      expect(data?.sources?.[path]).toEqual(quoted(path));

    expect((await readFicha(recompraOf.chat.id))?.confirmed).toEqual(amounts);
    expect(await recompraOf.blockers()).toEqual([]);

    const forBob = await readPublishedTender(recompraOf.tenderId);

    expect(forBob.tender.budget).toEqual({ available: 480000000 });
    expect(forBob.tender).not.toHaveProperty("previousTender");
  });

  it("refuses to publish a Ficha amount that differs from the current confirmation until the Ficha matches it, then publishes the confirmed amount", async () => {
    const recompraOf = await rebuilt();
    const corrected = confirmations.map((entry) =>
      entry.path === "previousTender.estimatedAmount"
        ? { ...entry, value: 510000000, quote: "estimado es $510.000.000" }
        : entry,
    );

    await recompraOf.say(confirmedAll);
    await recompraOf.register({ ...withBudget, confirmed: confirmations });
    await recompraOf.reconstruct();
    await recompraOf.say("Corrijo: el monto estimado es $510.000.000.");
    await recompraOf.register({ ...withBudget, confirmed: corrected });
    await recompraOf.reconstruct();

    const stored = await recompraOf.stored();

    await writeTenderPart({
      id: recompraOf.tenderId,
      ownerId: buyer.id,
      writer: "user",
      write: tenderWrite.parse({
        part: "previousTender",
        value: { ...stored?.previousTender, estimatedAmount: 500000000 },
      }),
    });

    expect(await recompraOf.blockers()).toEqual([
      "previousTender.estimatedAmount",
    ]);
    expect((await readFicha(recompraOf.chat.id))?.confirmed).toEqual([
      "previousTender.awardedAmount",
      "previousTender.unitAmounts",
    ]);

    await recompraOf.reconstruct();

    expect(await recompraOf.blockers()).toEqual([]);
    expect(await recompraOf.stored()).toMatchObject({
      previousTender: { estimatedAmount: 510000000 },
    });
  });

  it("publishes the corrected amount, confirmed, when the person corrects it after the last reconstruction", async () => {
    const recompraOf = await rebuilt();
    const corrected = confirmations.map((entry) =>
      entry.path === "previousTender.estimatedAmount"
        ? { ...entry, value: 510000000, quote: "estimado es $510.000.000" }
        : entry,
    );

    await recompraOf.say(confirmedAll);
    await recompraOf.register({ ...withBudget, confirmed: confirmations });
    await recompraOf.reconstruct();
    expect(await recompraOf.stored()).toMatchObject({
      previousTender: { estimatedAmount: 500000000 },
    });

    await recompraOf.say("Corrijo: el monto estimado es $510.000.000.");
    await recompraOf.register({ ...withBudget, confirmed: corrected });

    const ficha = await readFicha(recompraOf.chat.id);

    expect(ficha?.data.previousTender?.estimatedAmount).toBe(510000000);
    expect(ficha?.confirmed).toEqual(amounts);
    expect(await recompraOf.blockers()).toEqual([]);
    expect(await recompraOf.stored()).toMatchObject({
      previousTender: { estimatedAmount: 510000000 },
    });
  });

  it("refuses a reconstruction computed for a need that changed before it was written, so the corrected amount stays", async () => {
    const recompraOf = await rebuilt();
    const confirmedNeed: Need = { ...withBudget, confirmed: confirmations };
    const corrected = confirmations.map((entry) =>
      entry.path === "previousTender.estimatedAmount"
        ? { ...entry, value: 510000000, quote: "estimado es $510.000.000" }
        : entry,
    );

    await recompraOf.say(confirmedAll);
    await recompraOf.register(confirmedNeed);

    const late = reconstruct(
      { need: confirmedNeed, facts: recompraOf.facts },
      recompraOf.files,
    );

    await recompraOf.say("Corrijo: el monto estimado es $510.000.000.");
    await recompraOf.register({ ...withBudget, confirmed: corrected });

    await expect(
      writeConversationTender(
        recompraOf.chat,
        "history-analyst",
        late.writes,
        late.withheld,
        confirmedNeed,
      ),
    ).rejects.toMatchObject({ status: 409 });
    expect(await recompraOf.stored()).toMatchObject({
      previousTender: { estimatedAmount: 510000000 },
    });
    expect(await recompraOf.blockers()).toEqual([]);
  });

  it("keeps an amount the person no longer confirms as an Abastecimiento Pendiente with its page", async () => {
    const recompraOf = await rebuilt();

    await recompraOf.say(confirmedAll);
    await recompraOf.register({ ...withBudget, confirmed: confirmations });
    await recompraOf.reconstruct();
    await recompraOf.register({
      ...withBudget,
      confirmed: confirmations.filter(
        (entry) => entry.path !== "previousTender.awardedAmount",
      ),
    });

    const ficha = await readFicha(recompraOf.chat.id);

    expect(ficha?.data.previousTender?.awardedAmount).toEqual({
      pending: { role: "procurement", reason: expect.any(String) },
    });
    expect(
      (await recompraOf.stored())?.sources?.["previousTender.awardedAmount"],
    ).toEqual(
      recompraOf.facts.find(
        (fact) => fact.path === "previousTender.awardedAmount",
      )?.citation,
    );
    expect(await recompraOf.blockers()).toEqual([
      "previousTender.awardedAmount",
    ]);
  });

  it("reads a confirmation that an older database stored without its quote as no confirmation, so its amount is a Pendiente again", async () => {
    const recompraOf = await rebuilt();
    const unquoted = {
      ...withBudget,
      confirmed: confirmations.map(({ path, value }) => ({ path, value })),
    };

    await recompraOf.say(confirmedAll);
    await recompraOf.register({ ...withBudget, confirmed: confirmations });
    await recompraOf.reconstruct();
    await db
      .update(tenders)
      .set({ need: sql`${JSON.stringify(unquoted)}::jsonb` })
      .where(eq(tenders.id, recompraOf.tenderId));

    expect((await readFicha(recompraOf.chat.id))?.confirmed).toEqual([]);
    expect(await recompraOf.need()).toEqual({ ...withBudget, confirmed: [] });
    expect(await recompraOf.blockers()).toEqual([...amounts].sort());

    await recompraOf.reconstruct();

    expect((await readFicha(recompraOf.chat.id))?.data.previousTender).toEqual(
      rebuiltPrevious,
    );
  });

  it("refuses to publish an amount nobody confirmed, even one written straight into the Ficha", async () => {
    const recompraOf = await rebuilt();

    await writeTenderPart({
      id: recompraOf.tenderId,
      ownerId: buyer.id,
      writer: "user",
      write: tenderWrite.parse({
        part: "previousTender",
        value: previous.previousTender,
      }),
    });

    expect(await recompraOf.blockers()).toEqual([...amounts].sort());
    expect((await readFicha(recompraOf.chat.id))?.confirmed).toEqual([]);
  });

  it.each([
    [
      "Confirmo el monto adjudicado de $234.892.700",
      "awardedAmount",
      234892700,
    ],
    ["Confirmo $500.000.000 impuestos incluidos", "estimatedAmount", 500000000],
  ] as const)(
    "accepts «%s» as the buyer's confirmation and shows it confirmed in the Ficha",
    async (said, field, value) => {
      const recompraOf = await rebuilt();
      const path = "previousTender." + field;

      await recompraOf.say(said);

      expect(
        await recompraOf.register({
          ...withBudget,
          confirmed: [{ path, value, quote: said }],
        }),
      ).toEqual({ tenderId: recompraOf.tenderId, awaitingRebuild: [] });

      await recompraOf.reconstruct();

      const ficha = await readFicha(recompraOf.chat.id);

      expect(ficha?.data.previousTender?.[field]).toBe(value);
      expect(ficha?.confirmed).toEqual([path]);
    },
  );

  it.each([
    ["Confirmo $500 millones.", "Confirmo $500 millones."],
    ["Confirmo 500 mil pesos", "Confirmo 500 mil pesos"],
    ["Confirmo $500 M$", "Confirmo $500 M$"],
    ["Confirmo 500 UF", "Confirmo 500 UF"],
    ["Confirmo $500 millones.", "Confirmo $500"],
  ])(
    "refuses «%s», quoted as «%s», as 500 pesos, keeps the amount a Pendiente and asks for every digit",
    async (said, quote) => {
      const recompraOf = await rebuilt();
      const path = "previousTender.estimatedAmount";

      await recompraOf.say(said);

      expect(
        await recompraOf.register({
          ...withBudget,
          confirmed: [{ path, value: 500, quote }],
        }),
      ).toEqual({
        rejected: expect.any(String),
        issues: [
          {
            path,
            message: expect.stringContaining("«Confirmo $500.000.000»"),
          },
        ],
      });
      expect(await recompraOf.need()).toEqual(withBudget);

      await recompraOf.reconstruct();

      const ficha = await readFicha(recompraOf.chat.id);

      expect(ficha?.data.previousTender).toEqual(rebuiltPrevious);
      expect(ficha?.confirmed).toEqual([]);
      expect(await recompraOf.blockers()).toEqual([...amounts].sort());
    },
  );

  it.each([
    ["no buyer message in the conversation", async () => {}, confirmations],
    [
      "a buyer message that states another amount",
      (chat: Awaited<ReturnType<typeof rebuilt>>) =>
        chat.say("Confirmo el monto adjudicado de $230.000.000."),
      [
        {
          path: "previousTender.awardedAmount",
          value: 234892700,
          quote: "Confirmo el monto adjudicado de $230.000.000",
        },
      ],
    ],
    [
      "the amount stated only in KAI's own reply",
      (chat: Awaited<ReturnType<typeof rebuilt>>) =>
        chat.say(
          "¿Qué montos faltan?",
          "Falta confirmar el monto adjudicado de $234.892.700.",
        ),
      [
        {
          path: "previousTender.awardedAmount",
          value: 234892700,
          quote: "monto adjudicado de $234.892.700",
        },
      ],
    ],
    [
      "the amount the buyer wrote in another conversation",
      async () => (await recompra()).say(confirmedAll),
      confirmations,
    ],
  ])(
    "refuses a confirmation with %s, keeps each amount a Pendiente and blocks publishing",
    async (_, setup, confirmed) => {
      const recompraOf = await rebuilt();

      await setup(recompraOf);

      expect(await recompraOf.register({ ...withBudget, confirmed })).toEqual({
        rejected: expect.any(String),
        issues: confirmed.map(({ path }) => ({
          path,
          message: expect.any(String),
        })),
      });
      expect(
        (
          await readTender.run(
            {},
            {
              signal: AbortSignal.timeout(10000),
              caller: kai,
              conversation: recompraOf.chat,
              files: [],
              paid: noPaidCalls,
            },
          )
        ).tender?.need,
      ).toEqual(withBudget);

      await recompraOf.reconstruct();

      const ficha = await readFicha(recompraOf.chat.id);

      expect(ficha?.data.previousTender).toEqual(rebuiltPrevious);
      expect(ficha?.confirmed).toEqual([]);
      expect(await recompraOf.blockers()).toEqual([...amounts].sort());
    },
  );
});

it("stores a contract length stated in chat without a rebuild and keeps every other datum", async () => {
  const chat = await recompra();
  const months = "general.contract.durationMonths";

  await chat.register(unchanged);
  await chat.reconstruct();
  const before = await chat.stored();
  const deadline = {
    ...unchanged,
    changes: [{ dimension: "deadlines" as const, value: 18 }],
  };

  expect(before?.general?.contract.durationMonths).not.toBe(18);
  expect(await chat.register(deadline)).toMatchObject({ awaitingRebuild: [] });
  const after = await chat.stored();
  const without = (data: typeof before) => {
    const sources = Object.fromEntries(
      Object.entries(data?.sources ?? {}).filter(([path]) => path !== months),
    );
    const contract = { ...data?.general?.contract, durationMonths: 0 };
    return { ...data, general: { ...data?.general, contract }, sources };
  };

  expect(after?.general?.contract.durationMonths).toBe(18);
  expect(after?.sources?.[months]).toBeUndefined();
  expect(without(after)).toEqual(without(before));
  expect(await chat.need()).toEqual(deadline);
});

it("K4 stores the explicit exclusion independently of the cited text and later partial registrations", async () => {
  const quote = "Limpieza del cauce y retiro de árboles";
  const file = {
    id: "a",
    name: "Bases técnicas.pdf",
    pages: [unchanged.previousTender + "\n" + quote],
  };
  const chat = await recompra([file]);
  const facts = [
    {
      path: "requirement.scope",
      value: quote,
      citation: { attachmentId: file.id, page: 1, quote },
    },
  ];
  const change = {
    ...unchanged,
    changes: [{ dimension: "scope" as const, value: "Limpieza del cauce" }],
    exclusions: ["Retiro de árboles"],
  };
  await chat.register(change);
  for (const need of [change, unchanged]) {
    await chat.register(need);
    const result = await chat.reconstruct(facts);
    if ("rejected" in result) throw new Error(result.rejected);
    expect(result.questions.map((q) => q.dimension)).not.toContain("scope");
    expect((await chat.stored())?.requirement).toMatchObject({
      scope: "Limpieza del cauce",
      exclusions: ["Retiro de árboles"],
    });
    expect(file.pages[0]).toContain(quote);
  }
});

it("K2 guards corrections by owner and revision and replays K4 on a guided draft", async () => {
  const files = [
    {
      id: crypto.randomUUID(),
      name: "Bases técnicas",
      pages: [
        unchanged.previousTender +
          "\nLimpieza del cauce y retiro de árboles.\nTramo A | 200 m",
      ],
    },
  ];
  const chat = await recompra(files);
  const registered = await chat.register({ ...unchanged, guided: true });
  await chat.reconstruct([]);
  const before = (await readFicha(chat.chat.id))?.review;
  if (!before) throw new Error("Missing review");
  const edit = {
    revision: before.revision,
    answers: {
      objective: "Mantención preventiva",
      scope: "Tramo A",
      removal: "Excluir" as const,
    },
    edits: [],
  };
  await expect(
    editReview({ ...chat.chat, ownerId: crypto.randomUUID() }, edit),
  ).rejects.toMatchObject({ status: 404 });
  await editReview(chat.chat, edit);
  await expect(editReview(chat.chat, edit)).rejects.toMatchObject({
    status: 409,
  });
  const updated = await chat.register({
    ...unchanged,
    changes: [{ dimension: "scope", value: "Limpieza del cauce" }],
    exclusions: ["Retiro de árboles"],
  });
  // The new scope waits in the need until the rebuild below.
  expect(updated).toEqual({
    ...registered,
    awaitingRebuild: ["scope"],
    notSaved: expect.stringContaining("NOT saved in the draft: scope."),
  });
  for (let i = 0; i < 2; i++) {
    const result = await chat.reconstruct([]);
    expect(result).toMatchObject({ questions: [] });
    const stored = await readConversationTender(chat.chat);
    expect(stored?.data.requirement).toMatchObject({
      scope: expect.stringContaining("Limpieza del cauce"),
      exclusions: expect.arrayContaining([
        "Retiro de árboles",
        "Retiro extraordinario por el aluvión de 2025",
      ]),
    });
    expect(stored?.data.requirement?.scope).toContain("Tramo A");
    expect(stored?.data.budget?.available).toMatchObject({
      pending: { role: "finance" },
    });
  }
});

describe("reading the stated facts in one step", () => {
  it("keeps the complete description and a verifiable excerpt when the statement exceeds 500 characters", async () => {
    const { chat, files, register, stored } = await recompra();
    const description = "Limpieza periódica de cauces y taludes. "
      .repeat(15)
      .trim();
    const bases = files[1];
    bases.pages[0] = bases.pages[0]
      .replace(/\s+/g, " ")
      .replace(previous.general.description, description);
    expect(bases.pages[0]).toContain(description);
    const context = {
      signal: AbortSignal.timeout(10000),
      caller: analyst,
      conversation: chat,
      files,
      paid: noPaidCalls,
    };
    await register(unchanged);
    const { facts } = await readStatedFacts.run({}, context);
    expect(facts).toContainEqual(
      expect.objectContaining({
        path: "general.description",
        value: description,
      }),
    );
    await reconstructTender.run(
      { facts: [], includeStatedFacts: true },
      context,
    );
    const data = await stored();
    expect(data?.general?.description).toBe(description);
    expect(data?.requirement?.objective).toBe(previous.requirement.objective);
    const source = data?.sources?.["general.description"];
    expect(source?.attachmentId).toBe(bases.id);
    expect(source?.page).toBe(1);
    expect(source?.quote).toContain("Limpieza periódica de cauces");
    expect(bases.pages[0]).toContain(source?.quote);
  });

  it("reuses the four PDFs without copying the facts and drops them on an explicit empty rebuild", async () => {
    const { chat, files, register, stored } = await recompra();
    const crossed = {
      id: "crossed",
      name: "otras bases.pdf",
      pages: [
        "Licitación pública ID: «2345-97-LR26». Plazo del contrato: 6 meses.",
      ],
    };
    const context = {
      signal: AbortSignal.timeout(10000),
      caller: analyst,
      conversation: chat,
      files: [crossed, ...files],
      paid: noPaidCalls,
    };
    await register(unchanged);
    const report = await reconstructTender.run(
      { facts: [], includeStatedFacts: true },
      context,
    );
    expect(report).toMatchObject({ conflicts: [{ name: crossed.name }] });
    const data = await stored();
    expect(data?.general).toEqual(previous.general);
    expect(data?.sources?.["general.contract.durationMonths"]).toEqual(
      citedData(files.map((file) => file.id)).find(
        (entry) => entry.path === "general.contract.durationMonths",
      )?.citation,
    );
    expect(data?.previousTender?.awardedAmount).toMatchObject({
      pending: { role: "procurement" },
    });
    await reconstructTender.run(
      { facts: [], includeStatedFacts: false },
      context,
    );
    expect((await stored())?.general).toBeUndefined();
  });

  it("returns the cited statements of the registered tender's files and none of a crossed file", async () => {
    const own = await readPreviousTender();
    const crossed: DocumentText = {
      id: "crossed",
      name: "otra licitación.pdf",
      pages: [
        "Licitación pública ID: «2345-97-LR26». Plazo del contrato: 6 meses.",
      ],
    };
    const { chat, register } = await recompra([...own, crossed]);
    const context = {
      signal: AbortSignal.timeout(10000),
      caller: analyst,
      conversation: chat,
      files: [...own, crossed],
      paid: noPaidCalls,
    };

    expect(await readStatedFacts.run({}, context)).toEqual({ facts: [] });

    await register(unchanged);
    const { facts } = await readStatedFacts.run({}, context);

    expect(facts).toEqual(citedData(own.map((file) => file.id)));
    expect(facts.some((f) => f.citation.attachmentId === "crossed")).toBe(
      false,
    );
  });
});
