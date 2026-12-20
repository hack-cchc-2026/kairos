import { confirmDemoBudget } from "./confirm-budget";
import "dotenv/config";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { profiles } from "../src/profile";
import { runTurn } from "../src/server/agent";
import { user } from "../src/server/auth-schema";
import { db } from "../src/server/db";
import { verifySources } from "../src/server/files";
import { conversations, tenders } from "../src/server/schema";
import { admit, complete, context, readThread } from "../src/server/store";
import {
  publishTender,
  readPublishedTender,
  registerConversationNeed,
  writeTenderPart,
} from "../src/server/tender-store";
import type { DocumentText } from "../src/shared/contracts";
import { demoTender } from "../src/tenders/demo";
import { previous } from "../src/tenders/demo-previous";
import { startWork } from "../src/tenders/repurchase";
import { findPending } from "../src/tenders/rules";
import { tenderWrite } from "../src/tenders/schema";
import { readPreviousTender } from "./previous-tender";
import { toConfirm } from "./rebuilt";

const buyer = {
  id: crypto.randomUUID(),
  name: "Abastecimiento de prueba",
  email: crypto.randomUUID() + "@example.invalid",
  role: "buyer" as const,
};

beforeAll(async () => {
  await db.insert(user).values(buyer);
});

afterAll(() => db.$client.end());

const conversation = async () => {
  const [row] = await db
    .insert(conversations)
    .values({ userId: buyer.id })
    .returning({ id: conversations.id });

  return row.id;
};

const attachments = async () =>
  (await readPreviousTender()).map((file) => ({
    ...file,
    id: crypto.randomUUID(),
  }));

async function turn(chat: string, text: string, files: DocumentText[]) {
  const admitted = await admit(
    chat,
    {
      requestId: crypto.randomUUID(),
      inputHash: crypto.randomUUID(),
      text,
      model: "demo",
      timeoutMs: 60000,
    },
    files,
  );

  if (admitted.duplicate) throw new Error("Turno repetido.");

  const activity: string[] = [];
  const input = await context(chat);
  const result = await runTurn(
    {
      ...input,
      conversationId: chat,
      ownerId: buyer.id,
      artifact: admitted.artifact,
      text,
    },
    profiles.kai,
    AbortSignal.timeout(20000),
    (event) => {
      if (event.type === "activity") activity.push(event.label);
    },
    "demo",
  );

  await complete(admitted.message, {
    ...result,
    usage: { input: 0, output: 0 },
    costUsd: 0,
    sources: [],
    base: admitted.artifact,
  });

  return { text: result.text, activity };
}

it("rebuilds the Ficha in demo mode from the PDFs the person attaches over two turns", async () => {
  const chat = await conversation();
  const files = await attachments();

  const first = await turn(
    chat,
    "Recompra de la licitación 2345-96-LR26.",
    files.slice(0, 3),
  );

  expect(first.activity).toEqual([
    "registerNeed",
    "history-analyst · reconstructTender",
  ]);
  expect(first.text).toContain(
    "Registré la recompra de la licitación 2345-96-LR26.",
  );
  expect((await readThread(chat)).tender?.data).toMatchObject({
    requirement: previous.requirement,
    items: previous.items,
  });

  const second = await turn(
    chat,
    "Te adjunto el acta de adjudicación.",
    files.slice(3),
  );
  const ficha = (await readThread(chat)).tender;
  const sources = ficha?.sources ?? {};
  const bases = "2345-96-LR26 bases administrativas (sintético).pdf";
  const acta = "2345-96-LR26 acta de adjudicación (sintético).pdf";
  const estimated =
    "Monto total estimado de la contratación: $500.000.000 impuestos incluidos.";
  const awarded = "Monto adjudicado: $234.892.700 impuestos incluidos.";
  const unit = "Montos unitarios adjudicados: $2.301.000.";
  const toConfirm = (name: string, quote: string, page: number) =>
    "Confirma el monto: el PDF «" +
    name +
    "» dice «" +
    quote +
    "» en la página " +
    page +
    ".";
  const pending = (reason: string) => ({
    pending: { role: "procurement", reason },
  });
  const pendingPaths = new Set(
    findPending(ficha?.data).map((issue) => issue.path),
  );

  expect(second.activity).toEqual(["history-analyst · reconstructTender"]);
  expect(ficha?.data).toEqual({
    ...previous,
    previousTender: {
      ...previous.previousTender,
      estimatedAmount: pending(toConfirm(bases, estimated, 2)),
      awardedAmount: pending(toConfirm(acta, awarded, 1)),
      unitAmounts: pending(toConfirm(acta, unit, 1)),
    },
    budget: {
      available: { pending: { role: "finance", reason: expect.any(String) } },
    },
  });
  expect(Object.keys(sources)).toHaveLength(68);
  expect(verifySources(Object.values(sources), files)).toHaveLength(68);
  expect(
    Object.keys(sources).filter((path) => !pendingPaths.has(path)),
  ).toHaveLength(65);
  expect(
    Object.keys(sources)
      .filter((path) => pendingPaths.has(path))
      .sort(),
  ).toEqual([
    "previousTender.awardedAmount",
    "previousTender.estimatedAmount",
    "previousTender.unitAmounts",
  ]);
  expect(sources["previousTender.estimatedAmount"]).toMatchObject({
    name: bases,
    page: 2,
    quote: estimated,
  });
  expect(sources["previousTender.awardedAmount"]).toMatchObject({
    name: acta,
    page: 1,
    quote: awarded,
  });
  expect(sources["previousTender.unitAmounts"]).toMatchObject({
    name: acta,
    page: 1,
    quote: unit,
  });
  expect(second.text).toBe(
    [
      "KAI · Modo de prueba · Reconstruí la Ficha desde 4 PDF: 65 datos con su página de origen.",
      "Pendientes con su rol: 4.",
      "Montos que Abastecimiento debe confirmar en su página:",
      toConfirm(bases, estimated, 2),
      toConfirm(acta, awarded, 1),
      toConfirm(acta, unit, 1),
      "Para confirmarlos, escribí «Confirmo» y cada monto en pesos con todos sus dígitos, por ejemplo «Confirmo $500.000.000».",
      "Revisá la pestaña Ficha.",
    ].join("\n"),
  );
});

it("records the amounts the buyer confirms in a third turn, so the Licitación can be published for Bob", async () => {
  const chat = await conversation();
  const files = await attachments();
  const amounts = [
    "previousTender.estimatedAmount",
    "previousTender.awardedAmount",
    "previousTender.unitAmounts",
  ];

  await turn(
    chat,
    "Recompra de la licitación 2345-96-LR26.",
    files.slice(0, 3),
  );
  await turn(chat, "Te adjunto el acta de adjudicación.", files.slice(3));

  const third = await turn(
    chat,
    "Confirmo los montos: estimado $500.000.000, adjudicado $234.892.700 y unitarios $2.301.000.",
    [],
  );
  const ficha = (await readThread(chat)).tender;

  expect(third.activity).toEqual(["registerNeed"]);
  expect(third.text).toBe(
    [
      "KAI · Modo de prueba · Registré los montos que confirmaste: $500.000.000, $234.892.700 y $2.301.000.",
      "Ficha: 65 datos con su página de origen y 3 montos confirmados por Abastecimiento.",
      "Pendientes con su rol: 1.",
      "Ningún monto de la licitación anterior bloquea la publicación.",
      "Revisá la pestaña Ficha.",
    ].join("\n"),
  );
  expect(ficha?.data.previousTender).toEqual(previous.previousTender);
  expect(ficha?.confirmed).toEqual(amounts);
  expect(ficha?.amountReview?.confirmed).toBe(false);
  expect(Object.keys(ficha?.sources ?? {})).toHaveLength(68);
  expect(findPending(ficha?.data).map((issue) => issue.path)).toEqual([
    "budget.available",
  ]);

  const [row] = await db
    .select({ id: tenders.id, need: tenders.need })
    .from(tenders)
    .where(eq(tenders.conversationId, chat));
  const owned = { id: row.id, ownerId: buyer.id };

  expect(row.need).toEqual({
    previousTender: "2345-96-LR26",
    changes: [],
    confirmed: [
      {
        path: "previousTender.estimatedAmount",
        value: 500000000,
        quote: "Confirmo los montos: estimado $500.000.000",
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
    ],
  });

  for (const part of [
    "costing",
    "procedure",
    "schedule",
    "budget",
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
  expect((await publishTender({ ...owned, actor: "kai" })).status).toBe(
    "published",
  );
  expect((await readPublishedTender(row.id)).tender).toMatchObject({
    general: previous.general,
    items: previous.items,
    budget: demoTender.budget,
  });
});

async function rebuiltChat() {
  const chat = await conversation();
  const files = await attachments();

  await turn(
    chat,
    "Recompra de la licitación 2345-96-LR26.",
    files.slice(0, 3),
  );
  await turn(chat, "Te adjunto el acta de adjudicación.", files.slice(3));

  return chat;
}

const storedNeed = async (chat: string) =>
  (
    await db
      .select({ need: tenders.need })
      .from(tenders)
      .where(eq(tenders.conversationId, chat))
  )[0]?.need;

const historicalAmounts = [
  "previousTender.awardedAmount",
  "previousTender.estimatedAmount",
  "previousTender.unitAmounts",
];

it("records no amount when the buyer's third turn refuses to confirm them", async () => {
  const chat = await rebuiltChat();

  const third = await turn(
    chat,
    "No confirmo los montos: estimado $500.000.000, adjudicado $234.892.700 y unitarios $2.301.000.",
    [],
  );
  const ficha = (await readThread(chat)).tender;

  expect(third.activity).toEqual([]);
  expect(third.text).toBe(
    [
      "KAI · Modo de prueba · No registré ningún monto: tu mensaje no afirma los montos pendientes.",
      "Para confirmarlos, escribí «Confirmo» y cada monto en pesos con todos sus dígitos, por ejemplo «Confirmo $500.000.000».",
      "Ficha: 65 datos con su página de origen y 0 montos confirmados por Abastecimiento.",
      "Pendientes con su rol: 4.",
      "Revisá la pestaña Ficha.",
    ].join("\n"),
  );
  expect(ficha?.confirmed).toEqual([]);
  expect((await storedNeed(chat))?.confirmed).toBeUndefined();
  expect(
    findPending(ficha?.data)
      .map((issue) => issue.path)
      .filter((path) => historicalAmounts.includes(path))
      .sort(),
  ).toEqual(historicalAmounts);
});

it("records only the amount the buyer affirms in a partial confirmation", async () => {
  const chat = await rebuiltChat();

  const third = await turn(
    chat,
    "Confirmo el estimado $500.000.000, pero no el adjudicado $234.892.700, ni los unitarios $2.301.000.",
    [],
  );
  const ficha = (await readThread(chat)).tender;

  expect(third.activity).toEqual(["registerNeed"]);
  expect(third.text).toContain(
    "Registré los montos que confirmaste: $500.000.000.",
  );
  expect(ficha?.confirmed).toEqual(["previousTender.estimatedAmount"]);
  expect((await storedNeed(chat))?.confirmed).toEqual([
    {
      path: "previousTender.estimatedAmount",
      value: 500000000,
      quote: "Confirmo el estimado $500.000.000",
    },
  ]);
  expect(ficha?.amountReview?.confirmed).toBe(false);
});

it("asks for the previous tender's code before it rebuilds anything", async () => {
  const chat = await conversation();
  const reply = await turn(
    chat,
    "Te adjunto las bases.",
    (await attachments()).slice(0, 1),
  );

  expect(reply.activity).toEqual([]);
  expect(reply.text).toBe(
    "KAI · Modo de prueba · Para reconstruir la Ficha necesito el código de la licitación anterior.",
  );
  expect((await readThread(chat)).tender).toBeNull();
});

it("uses no PDF of another tender and tells the buyer which files conflict", async () => {
  const chat = await conversation();
  const files = await attachments();
  const reply = await turn(
    chat,
    "Recompra de la licitación 2345-97-LR26.",
    files.slice(0, 3),
  );

  const [registered, ignored, ask] = reply.text.split("\n");

  expect(reply.activity).toEqual(["registerNeed"]);
  expect(registered).toBe(
    "KAI · Modo de prueba · Registré la recompra de la licitación 2345-97-LR26.",
  );
  expect(ignored).toMatch(/^No usé estos PDF porque son de otra licitación: /);

  for (const file of files.slice(0, 3))
    expect(ignored).toContain(file.name + " (2345-96-LR26)");

  expect(ask).toBe(
    "Adjuntá los PDF de la licitación anterior para reconstruir la Ficha.",
  );
  expect((await readThread(chat)).tender?.data).toEqual({});
});

it("uses no PDF that states no tender code and names it", async () => {
  const chat = await conversation();
  const files = await attachments();
  const unnamed = {
    id: crypto.randomUUID(),
    name: "acta sin código.pdf",
    pages: ["Monto adjudicado: $96.000.000 impuestos incluidos."],
  };
  const reply = await turn(chat, "Recompra de la licitación 2345-96-LR26.", [
    ...files.slice(0, 2),
    unnamed,
  ]);
  const ficha = (await readThread(chat)).tender;

  expect(reply.text.split("\n")).toContain(
    "No usé estos PDF porque no indican el código de su licitación: acta sin código.pdf.",
  );
  expect(ficha?.data.previousTender?.awardedAmount).toMatchObject({
    pending: { role: "procurement" },
  });
  expect(
    Object.values(ficha?.sources ?? {}).filter(
      (source) => source.attachmentId === unnamed.id,
    ),
  ).toEqual([]);
});

it("uses no PDF whose identity declaration holds two codes or an unreadable one and names each", async () => {
  const chat = await conversation();
  const files = await attachments();
  const awarded = "Monto adjudicado: $96.000.000 impuestos incluidos.";
  const twoCodes = {
    id: crypto.randomUUID(),
    name: "acta doble.pdf",
    pages: [
      "Licitación pública ID: «2345-96-LR26» y «2345-97-LR26».\n" + awarded,
    ],
  };
  const unreadable = {
    id: crypto.randomUUID(),
    name: "acta ilegible.pdf",
    pages: [
      "Se recompra lo de la licitación 2345-96-LR26.\nLicitación pública ID: «2345‐97‐LR26».\n" +
        awarded,
    ],
  };
  const reply = await turn(chat, "Recompra de la licitación 2345-96-LR26.", [
    files[0],
    twoCodes,
    unreadable,
  ]);
  const ficha = (await readThread(chat)).tender;

  expect(reply.text.split("\n")).toEqual(
    expect.arrayContaining([
      "No usé estos PDF porque indican más de una licitación: acta doble.pdf (2345-96-LR26, 2345-97-LR26).",
      "No usé estos PDF porque no se puede leer el código de licitación que declaran: acta ilegible.pdf.",
    ]),
  );
  expect(ficha?.data.previousTender?.awardedAmount).toMatchObject({
    pending: { role: "procurement" },
  });
});

it("drops the rebuilt Ficha and its citations when the person corrects the tender code", async () => {
  const chat = await conversation();
  const files = await attachments();

  await turn(
    chat,
    "Recompra de la licitación 2345-96-LR26.",
    files.slice(0, 3),
  );
  await turn(chat, "Te adjunto el acta de adjudicación.", files.slice(3));
  expect((await readThread(chat)).tender?.data.previousTender).toMatchObject({
    code: "2345-96-LR26",
    awardedAmount: toConfirm,
  });

  const corrected = await turn(
    chat,
    "Corrijo el código. Recompra de la licitación 2345-97-LR26.",
    [],
  );
  const ficha = (await readThread(chat)).tender;

  expect(corrected.text).toContain(
    "Registré la recompra de la licitación 2345-97-LR26.",
  );
  expect(ficha?.data).toEqual({});
  expect(ficha?.sources).toEqual({});
});

it("updates the selected tender's budget and scope without restarting the interview", async () => {
  const chat = await conversation();
  await registerConversationNeed(
    { id: chat, ownerId: buyer.id },
    {
      previousTender: previous.previousTender.code,
      changes: [],
      work: { ...startWork(), materialsOnly: true },
    },
  );
  await turn(chat, "Reconstruye la Ficha", await attachments());
  const before = (await readThread(chat)).tender;
  const source = before?.sources["requirement.objective"];
  expect(source).toBeDefined();

  const budget = await turn(chat, "Presupuesto disponible $420.000.000", []);
  expect(budget.text).not.toMatch(/entrevista|¿/i);
  expect((await readThread(chat)).tender?.data.budget?.available).toBe(
    420000000,
  );
  const changed = await turn(
    chat,
    "Mantén la limpieza del cauce, pero esta vez excluye el retiro de árboles",
    [],
  );
  expect(changed.text).not.toMatch(/entrevista|¿/i);
  const saved = (await readThread(chat)).tender;
  expect(saved?.data.requirement).toMatchObject({
    objective: previous.requirement.objective,
    scope: "Limpieza del cauce",
    exclusions: expect.arrayContaining(["Retiro de árboles"]),
  });
  expect(saved?.sources["requirement.objective"]).toEqual(source);
  expect(saved?.data.budget?.available).toBe(420000000);
  expect(saved?.review?.interview.pending).toEqual([]);
  expect(saved?.data.previousTender?.awardedAmount).toMatchObject({
    pending: { role: "procurement" },
  });
});

const code = "121-4-LR25";
const dossier = () => [
  {
    id: crypto.randomUUID(),
    name: "Bases administrativas.pdf",
    pages: [
      code,
      "Este proceso se regirá por el D.S. 250 de 2004 del Ministerio de Hacienda.",
      "",
      "La visita se realizará el 12 de agosto de 2025.",
      "",
      "",
      "",
      "",
      "Retiro extraordinario tras el aluvión de 2025.",
    ],
  },
  {
    id: crypto.randomUUID(),
    name: "Bases técnicas.pdf",
    pages: [code + "\nFrecuencia mensual."],
  },
  {
    id: crypto.randomUUID(),
    name: "Anexo.pdf",
    pages: [code + "\nTramo A | 200 m\nTramo B | 450 m"],
  },
];

it("uses the attached objective and does not turn a general reply into a removal decision", async () => {
  const chat = await conversation();
  const objective = "Prevenir desbordes en invierno";
  const file = {
    id: crypto.randomUUID(),
    name: "Bases.pdf",
    pages: [code + "\nQuebradas. Objetivo: «" + objective + "»."],
  };
  const opening = await turn(
    chat,
    "Volver a licitar la limpieza de quebradas " + code,
    [file],
  );
  expect(opening.text).toMatch(/¿.*cambiar/i);
  expect(opening.text).not.toMatch(/¿Qué objetivo/i);
  await turn(chat, "No, mantengamos lo anterior.", []);
  const { tender } = await readThread(chat);
  expect(tender?.data.requirement?.objective).toBe(objective);
  expect(tender?.review?.answers).toEqual({});
});

it("K1 asks once by stage, leaves three gaps open and closes at two, one and zero", async () => {
  const chat = await conversation();
  const opening = await turn(
    chat,
    "Quiero volver a licitar la limpieza de quebradas " + code,
    [],
  );
  expect(opening.text.match(/¿[^?]+\?/g)).toEqual([
    "¿Qué objetivo tiene la limpieza de quebradas en 2027?",
  ]);
  const follow = await turn(chat, "Mantención preventiva", dossier());
  expect(follow.text.match(/¿[^?]+\?/g)).toEqual([
    "¿Sigue incluido el retiro extraordinario por el aluvión de 2025?",
    "¿Qué tramos se van a limpiar esta vez?",
    "¿Para qué fecha se programa la nueva visita a terreno?",
    "¿Cuál es el presupuesto disponible para 2027?",
  ]);
  expect(follow.text).toMatch(/visita vencida/i);
  expect(follow.text).toContain("pág. 9");
  expect(follow.text).toContain("pág. 4");
  const open = await turn(
    chat,
    "Excluye el retiro extraordinario. El resto está por definir.",
    [],
  );
  expect(open.text).toContain("Entrevista abierta");
  expect(open.text).not.toContain("¿");
  const read = async () => (await readThread(chat)).tender;
  const before = await read();
  const [pending] = await db
    .select()
    .from(tenders)
    .where(eq(tenders.conversationId, chat));
  expect(pending.need?.changes).toEqual([]);
  await turn(chat, "Tramos A y B. Visita y presupuesto por definir.", []);
  const ficha = await read();
  expect(ficha?.review?.revision).toBeGreaterThan(
    before?.review?.revision ?? 0,
  );
  expect(ficha?.review?.interview).toMatchObject({
    closed: true,
    pending: [
      { key: "visit", role: "procurement" },
      { key: "budget", role: "finance" },
    ],
  });
  expect(ficha?.data.requirement).toMatchObject({
    objective: "Mantención preventiva",
    scope: "Tramos A y B",
    exclusions: ["Retiro extraordinario por el aluvión de 2025"],
  });
  await turn(chat, "Visita el 12 de agosto de 2027.", []);
  expect((await read())?.review?.interview.pending).toHaveLength(1);
  await turn(chat, "Presupuesto disponible $500.000.000", []);
  expect((await read())?.review?.interview.pending).toEqual([]);
  expect((await read())?.data.budget?.available).toEqual(500000000);
});

it("K4 keeps the explicit exclusion and the original through two reconstructions", async () => {
  const chat = await conversation();
  const files = await attachments();
  await turn(
    chat,
    "Recompra de la licitación 2345-96-LR26.",
    files.slice(0, 3),
  );
  const original = (await readThread(chat)).tender?.data.previousTender;
  const request =
    "Mantén la limpieza del cauce, pero esta vez excluye el retiro de árboles";
  for (const text of [
    request,
    "Reconstruye la Ficha",
    "Reconstruye la Ficha",
  ]) {
    const reply = await turn(chat, text, []);
    const ficha = (await readThread(chat)).tender;
    expect(ficha?.data.requirement).toMatchObject({
      scope: "Limpieza del cauce",
      exclusions: expect.arrayContaining(["Retiro de árboles"]),
    });
    expect(ficha?.data.previousTender).toEqual(original);
    expect(reply.text).not.toContain("¿Qué incluye");
  }
});

it("K1 starts before the code, links the intent once and keeps the scope on K2 quantity changes", async () => {
  const chat = await conversation();
  const opening = await turn(
    chat,
    "Quiero volver a licitar la limpieza de quebradas",
    [],
  );
  expect(opening.text.match(/¿/g)).toHaveLength(1);
  const follow = await turn(chat, "Mantención preventiva", dossier());
  expect(follow.text.match(/¿/g)).toHaveLength(4);
  await turn(chat, "No sé si se incluye. Tramos A y B.", []);
  await turn(chat, "Pasa el tramo B de 450 a 460 m", []);
  const ficha = (await readThread(chat)).tender;
  expect(ficha?.review?.answers).toEqual({
    objective: "Mantención preventiva",
    scope: "Tramos A y B",
  });
  expect(ficha?.data.items?.map((i) => i.quantity)).toEqual([200, 460]);
});
