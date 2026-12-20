import "dotenv/config";
import { execFileSync } from "node:child_process";
import { z } from "zod";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { UniverBody } from "../src/shared/univer";

const origin = "http://localhost:3010";

process.env.BETTER_AUTH_URL = origin;
process.env.BETTER_AUTH_SECRET = crypto.randomUUID();

const { auth } = await import("../src/auth");
const { api } = await import("../src/server/api");
const { db } = await import("../src/server/db");
const schema = await import("../src/server/schema");
const { context } = await import("../src/server/store");
const { openOffer } = await import("../src/server/offer-thread");
const { DEMO_TENDER_ID } = await import("../src/tenders/demo");
const { bodyFromText } = await import("../src/shared/univer");
const { maxCopyBytes } = await import("../src/shared/working-copy");

const {
  attachmentPages,
  attachments,
  conversations,
  messages,
  offerHistory,
  offers,
  publishedDocuments,
  runs,
  workingCopyRevisions,
} = schema;

type Account = { id: string; cookie: string };

async function account(role: "buyer" | "supplier"): Promise<Account> {
  const response = await auth.api.signUpEmail({
    body: {
      name: "Cuenta de prueba",
      email: crypto.randomUUID() + "@example.invalid",
      password: crypto.randomUUID(),
      role,
    },
    asResponse: true,
  });
  const { user } = z
    .object({ user: z.object({ id: z.string() }) })
    .parse(await response.json());
  const cookie = response.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");

  return { id: user.id, cookie };
}

let position = 0;

async function attach(conversationId: string, name: string, pages: string[]) {
  const [run] = await db
    .insert(runs)
    .values({
      conversationId,
      requestId: crypto.randomUUID(),
      inputHash: "h",
      deadline: new Date(Date.now() + 60000),
      model: "demo",
      status: "completed",
    })
    .returning({ id: runs.id });
  position += 1;
  const [message] = await db
    .insert(messages)
    .values({
      conversationId,
      runId: run.id,
      position,
      role: "user",
      text: "Importación de prueba",
    })
    .returning({ id: messages.id });
  const id = crypto.randomUUID();

  await db.insert(attachments).values({
    id,
    conversationId,
    messageId: message.id,
    name,
    originalSha256: "a".repeat(64),
  });
  await db
    .insert(attachmentPages)
    .values(pages.map((text, i) => ({ attachmentId: id, page: i + 1, text })));

  return id;
}

const register = (attachmentId: string, title: string) =>
  db.insert(publishedDocuments).values({ attachmentId, title });

async function plainConversation(userId: string) {
  const [row] = await db
    .insert(conversations)
    .values({ userId })
    .returning({ id: conversations.id });

  return row.id;
}

const long = (mark: string) => (mark + " línea\n").repeat(3200);
const bases = ["Bases\r\nartículo 1\n\n", "", "Anexo final\nfirma"];
const annex = [long("Primera"), long("Media"), long("Última")];

async function prepared() {
  const owner = await account("supplier");
  const { offerId, conversationId } = await openOffer({
    tenderId: DEMO_TENDER_ID,
    ownerId: owner.id,
  });
  const pdf = await attach(conversationId, "bases.pdf", bases);
  const docx = await attach(conversationId, "anexos.docx", annex);
  const own = await attach(conversationId, "certificado.pdf", ["Propio"]);

  await register(pdf, "Bases administrativas");
  await register(docx, "Anexos técnicos");

  return { owner, offerId, conversationId, pdf, docx, own };
}

const path = (conversationId: string, attachmentId: string) =>
  "/api/conversations/" + conversationId + "/working-copies/" + attachmentId;

const read = async (
  who: Account,
  conversationId: string,
  attachmentId: string,
) =>
  api.request(path(conversationId, attachmentId), {
    headers: { cookie: who.cookie },
  });

const save = async (
  who: Account,
  conversationId: string,
  attachmentId: string,
  body: string,
  from: string | null = origin,
) =>
  api.request(path(conversationId, attachmentId), {
    method: "PUT",
    body,
    headers: new Headers(
      [
        ["cookie", who.cookie],
        ["content-type", "application/json"],
        ["origin", from],
      ].filter((pair): pair is [string, string] => pair[1] !== null),
    ),
  });

const copy = (baseRevision: number, document: UniverBody) =>
  JSON.stringify({ baseRevision, document });

const original = (pages: string[]) => bodyFromText(pages.join("\n\n"));

function styled(): UniverBody {
  const plain = bodyFromText(
    "Oferta técnica\nPlazo de 30 días\nIncluye garantía",
  );
  const bullet = {
    listType: "BULLET_LIST" as const,
    listId: "plazos",
    nestingLevel: 0,
  };
  const [heading, ...items] = plain.paragraphs;

  return {
    ...plain,
    textRuns: [{ st: 0, ed: 14, ts: { bl: 1 as const } }],
    paragraphs: [
      { ...heading, paragraphStyle: { namedStyleType: 1 } },
      ...items.map((item) => ({ ...item, bullet })),
    ],
  };
}

const ofLength = (length: number) => bodyFromText("a".repeat(length - 2));

const savedRevisions = (attachmentId: string) =>
  db
    .select()
    .from(workingCopyRevisions)
    .where(eq(workingCopyRevisions.attachmentId, attachmentId))
    .orderBy(workingCopyRevisions.revision);

async function registeredAt(attachmentId: string) {
  const [row] = await db
    .select({ createdAt: publishedDocuments.createdAt })
    .from(publishedDocuments)
    .where(eq(publishedDocuments.attachmentId, attachmentId));

  return row.createdAt.toISOString();
}

const storedOriginal = async (attachmentId: string) => ({
  file: await db
    .select()
    .from(attachments)
    .where(eq(attachments.id, attachmentId)),
  pages: await db
    .select({ page: attachmentPages.page, text: attachmentPages.text })
    .from(attachmentPages)
    .where(eq(attachmentPages.attachmentId, attachmentId))
    .orderBy(attachmentPages.page),
});

beforeAll(() => {
  execFileSync("node_modules/.bin/tsx", ["scripts/seed-demo.ts"]);
});

afterAll(() => db.$client.end());

describe("a supplier's working copy of a published document", () => {
  it("opens the original as revision 0, its pages in order and separated by a blank line", async () => {
    const { owner, conversationId, pdf, docx } = await prepared();

    const response = await read(owner, conversationId, pdf);

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toStrictEqual({
      documentId: pdf,
      title: "Bases administrativas",
      document: original(bases),
      revision: 0,
      author: "user",
      createdAt: await registeredAt(pdf),
    });
    expect(original(bases).dataStream).toBe(
      "Bases\rartículo 1\r\r\r\r\r\rAnexo final\rfirma\r\n",
    );

    const longest = await (await read(owner, conversationId, docx)).json();

    expect(annex.join("").length).toBeGreaterThan(60000);
    expect(longest).toMatchObject({
      documentId: docx,
      title: "Anexos técnicos",
      document: original(annex),
      revision: 0,
    });
  });

  it("saves the whole styled copy and shows it again after a reload", async () => {
    const { owner, conversationId, docx } = await prepared();

    const saved = await save(owner, conversationId, docx, copy(0, styled()));

    expect(saved.status).toBe(200);
    expect(saved.headers.get("cache-control")).toBe("no-store");

    const [first] = await savedRevisions(docx);

    expect(await saved.json()).toStrictEqual({
      documentId: docx,
      title: "Anexos técnicos",
      document: styled(),
      revision: 1,
      author: "user",
      createdAt: first.createdAt.toISOString(),
    });

    const longer = bodyFromText(annex.join("\n\n") + "\nFirma del oferente");

    expect(longer.dataStream.length).toBeGreaterThan(60000);
    expect(
      (await save(owner, conversationId, docx, copy(1, longer))).status,
    ).toBe(200);

    const reloaded = await read(owner, conversationId, docx);

    expect(await reloaded.json()).toMatchObject({
      documentId: docx,
      document: longer,
      revision: 2,
      author: "user",
    });
    expect(await savedRevisions(docx)).toMatchObject([
      { revision: 1, document: styled() },
      { revision: 2, document: longer },
    ]);
  });

  it("leaves the original's text and file, what citations read and the Oferta unchanged", async () => {
    const { owner, offerId, conversationId, pdf } = await prepared();
    const oferta = () => db.select().from(offers).where(eq(offers.id, offerId));
    const history = () =>
      db.select().from(offerHistory).where(eq(offerHistory.offerId, offerId));
    const before = {
      file: await storedOriginal(pdf),
      offer: await oferta(),
      history: await history(),
    };

    const saved = await save(owner, conversationId, pdf, copy(0, styled()));

    expect(saved.status).toBe(200);
    expect(await storedOriginal(pdf)).toStrictEqual(before.file);
    expect(before.file.pages).toStrictEqual(
      bases.map((text, i) => ({ page: i + 1, text })),
    );

    const cited = (await context(conversationId)).files.find(
      (file) => file.id === pdf,
    );

    expect(cited?.pages).toStrictEqual(bases);
    expect(await oferta()).toStrictEqual(before.offer);
    expect(await history()).toStrictEqual(before.history);
  });

  it("refuses a save made from an older revision and keeps the newer copy", async () => {
    const { owner, conversationId, pdf } = await prepared();
    const mine = bodyFromText("Primera versión");

    expect((await save(owner, conversationId, pdf, copy(0, mine))).status).toBe(
      200,
    );

    const stale = await save(
      owner,
      conversationId,
      pdf,
      copy(0, bodyFromText("Versión de otra pestaña")),
    );

    expect(stale.status).toBe(409);
    expect((await save(owner, conversationId, pdf, copy(5, mine))).status).toBe(
      409,
    );
    expect(await (await read(owner, conversationId, pdf)).json()).toMatchObject(
      { document: mine, revision: 1 },
    );
    expect(await savedRevisions(pdf)).toHaveLength(1);
  });

  it("keeps one of two saves sent at once from the same revision", async () => {
    const { owner, conversationId, pdf } = await prepared();
    const tab = (text: string) =>
      save(owner, conversationId, pdf, copy(0, bodyFromText(text)));

    const statuses = await Promise.all([tab("Pestaña A"), tab("Pestaña B")]);

    expect(statuses.map((response) => response.status).sort()).toStrictEqual([
      200, 409,
    ]);
    expect(await savedRevisions(pdf)).toHaveLength(1);
  });

  it("refuses a malformed request or a document outside the supported subset", async () => {
    const { owner, conversationId, pdf } = await prepared();
    const document = styled();
    const nulled = {
      dataStream: "con\0nulo\r\n",
      textRuns: [],
      paragraphs: [{ startIndex: 8, paragraphId: "para_1" }],
      sectionBreaks: [{ sectionId: "section_1", startIndex: 9 }],
    };
    const refused = [
      "{",
      JSON.stringify({ baseRevision: 0 }),
      JSON.stringify({ baseRevision: 0, document, attachmentId: pdf }),
      JSON.stringify({ baseRevision: -1, document }),
      JSON.stringify({ baseRevision: 1.5, document }),
      JSON.stringify({ baseRevision: 2 ** 31, document }),
      JSON.stringify({ baseRevision: "0", document }),
      JSON.stringify({ page: 1, baseRevision: 0, text: "Una página" }),
      JSON.stringify({
        baseRevision: 0,
        document: { ...document, tables: [{}] },
      }),
      JSON.stringify({
        baseRevision: 0,
        document: { ...document, dataStream: "sin cierre" },
      }),
      JSON.stringify({ baseRevision: 0, document: nulled }),
    ];

    for (const body of refused)
      expect((await save(owner, conversationId, pdf, body)).status).toBe(400);

    expect(await savedRevisions(pdf)).toStrictEqual([]);
  });

  it("saves a copy up to the length limit and refuses a longer one", async () => {
    const { owner, conversationId, pdf } = await prepared();
    const write = (document: UniverBody) =>
      save(owner, conversationId, pdf, copy(0, document));

    expect((await write(ofLength(1_000_001))).status).toBe(400);
    expect((await write(ofLength(maxCopyBytes))).status).toBe(413);
    expect(await savedRevisions(pdf)).toStrictEqual([]);
    expect((await write(ofLength(1_000_000))).status).toBe(200);
  });

  it("refuses a save once the Oferta is sent and still shows the copy", async () => {
    const { owner, offerId, conversationId, pdf } = await prepared();
    const now = new Date();

    await db
      .update(offers)
      .set({ status: "submitted", submittedAt: now, updatedAt: now })
      .where(eq(offers.id, offerId));

    const refused = await save(
      owner,
      conversationId,
      pdf,
      copy(0, bodyFromText("Después del envío")),
    );

    expect(refused.status).toBe(409);
    expect(await savedRevisions(pdf)).toStrictEqual([]);

    const shown = await read(owner, conversationId, pdf);

    expect(shown.status).toBe(200);
    expect(await shown.json()).toMatchObject({
      document: original(bases),
      revision: 0,
    });
  });

  it("waits for a send in progress and refuses the save that would follow it", async () => {
    const { owner, offerId, conversationId, pdf } = await prepared();
    let pending: Promise<Response> | undefined;

    await db.transaction(async (tx) => {
      await tx
        .select({ id: offers.id })
        .from(offers)
        .where(eq(offers.id, offerId))
        .for("update");

      pending = save(
        owner,
        conversationId,
        pdf,
        copy(0, bodyFromText("Guardado durante el envío")),
      );

      await waitForLockedBackend();

      const now = new Date();

      await tx
        .update(offers)
        .set({ status: "submitted", submittedAt: now, updatedAt: now })
        .where(eq(offers.id, offerId));
    });

    expect((await pending)?.status).toBe(409);
    expect(await savedRevisions(pdf)).toStrictEqual([]);
  });
});

async function waitForLockedBackend() {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const { rows } = await db.execute<{ waiting: number }>(
      sql`select count(*)::int as waiting from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`,
    );

    if (rows[0].waiting > 0) return;

    await db.execute(sql`select pg_sleep(0.05)`);
  }

  throw new Error("The save never waited for the Oferta's lock.");
}

describe("who reaches a working copy", () => {
  const write = (text: string) => copy(0, bodyFromText(text));

  it("hides it from another supplier, including through their own Oferta", async () => {
    const { conversationId, pdf } = await prepared();
    const stranger = await account("supplier");
    const theirs = await openOffer({
      tenderId: DEMO_TENDER_ID,
      ownerId: stranger.id,
    });
    const body = write("Ajeno");

    expect((await read(stranger, conversationId, pdf)).status).toBe(404);
    expect((await save(stranger, conversationId, pdf, body)).status).toBe(404);
    expect((await read(stranger, theirs.conversationId, pdf)).status).toBe(404);
    expect(
      (await save(stranger, theirs.conversationId, pdf, body)).status,
    ).toBe(404);
    expect(await savedRevisions(pdf)).toStrictEqual([]);
  });

  it("refuses a buyer account", async () => {
    const { conversationId, pdf } = await prepared();
    const buyer = await account("buyer");
    const own = await plainConversation(buyer.id);
    const body = write("KAI");

    expect((await read(buyer, conversationId, pdf)).status).toBe(403);
    expect((await save(buyer, conversationId, pdf, body)).status).toBe(403);
    expect((await read(buyer, own, pdf)).status).toBe(403);
    expect(await savedRevisions(pdf)).toStrictEqual([]);
  });

  it("refuses an unmarked attachment, another conversation and a malformed id", async () => {
    const { owner, conversationId, pdf, own } = await prepared();
    const other = await plainConversation(owner.id);
    const loose = await attach(other, "suelto.pdf", ["Suelto"]);

    await register(loose, "Registrado fuera de una Oferta");

    const body = write("Fuera de alcance");
    const refused = [
      [conversationId, own],
      [other, pdf],
      [conversationId, loose],
      [other, loose],
      [conversationId, "no-es-un-id"],
      [conversationId, crypto.randomUUID()],
    ];

    for (const [chat, attachment] of refused) {
      expect((await read(owner, chat, attachment)).status).toBe(404);
      expect((await save(owner, chat, attachment, body)).status).toBe(404);
    }

    expect(await savedRevisions(pdf)).toStrictEqual([]);
    expect(await savedRevisions(loose)).toStrictEqual([]);
  });

  it("refuses a signed-out request and a save from another origin", async () => {
    const { owner, conversationId, pdf } = await prepared();
    const body = write("Sin origen");
    const signedOut = { id: owner.id, cookie: "" };

    expect((await read(signedOut, conversationId, pdf)).status).toBe(401);
    expect(
      (await save(owner, conversationId, pdf, body, "https://evil.example"))
        .status,
    ).toBe(403);
    expect((await save(owner, conversationId, pdf, body, null)).status).toBe(
      403,
    );
    expect(await savedRevisions(pdf)).toStrictEqual([]);
  });
});

describe("the Oferta's conversation", () => {
  it("titles only the attachments registered as published under its own Oferta", async () => {
    const { owner, conversationId, pdf, docx, own } = await prepared();
    const other = await plainConversation(owner.id);
    const loose = await attach(other, "suelto.pdf", ["Suelto"]);

    await register(loose, "Registrado fuera de una Oferta");

    const thread = await (
      await api.request("/api/conversations/" + conversationId, {
        headers: { cookie: owner.cookie },
      })
    ).json();
    const titled = (originalId: string, publishedTitle: string | null) =>
      expect.objectContaining({ originalId, publishedTitle });

    expect(thread).toMatchObject({
      files: expect.arrayContaining([
        titled(pdf, "Bases administrativas"),
        titled(docx, "Anexos técnicos"),
        titled(own, null),
      ]),
    });

    const plain = await (
      await api.request("/api/conversations/" + other, {
        headers: { cookie: owner.cookie },
      })
    ).json();

    expect(plain).toMatchObject({
      files: [{ originalId: loose, publishedTitle: null }],
    });
  });
});

describe("the database", () => {
  const rejected = (code: string) => ({ cause: { code } });
  const document = bodyFromText("Guardado");

  it("stores a revision only for a registered document, numbered from 1", async () => {
    const { conversationId, pdf, own } = await prepared();

    await expect(
      db
        .insert(workingCopyRevisions)
        .values({ attachmentId: own, revision: 1, document }),
    ).rejects.toMatchObject(rejected("23503"));
    await expect(
      db
        .insert(workingCopyRevisions)
        .values({ attachmentId: pdf, revision: 0, document }),
    ).rejects.toMatchObject(rejected("23514"));
    await expect(
      register(crypto.randomUUID(), "Sin adjunto"),
    ).rejects.toMatchObject(rejected("23503"));
    await expect(register(pdf, "Otro título")).rejects.toMatchObject(
      rejected("23505"),
    );
    await expect(
      register(await attach(conversationId, "vacío.pdf", ["x"]), "  "),
    ).rejects.toMatchObject(rejected("23514"));
  });

  it("keeps every saved revision unchanged", async () => {
    const { pdf } = await prepared();
    const row = { attachmentId: pdf, revision: 1, document };
    const one = and(
      eq(workingCopyRevisions.attachmentId, pdf),
      eq(workingCopyRevisions.revision, 1),
    );

    await db.insert(workingCopyRevisions).values(row);

    await expect(
      db
        .insert(workingCopyRevisions)
        .values({ ...row, document: bodyFromText("Repetido") }),
    ).rejects.toMatchObject(rejected("23505"));
    await expect(
      db
        .update(workingCopyRevisions)
        .set({ document: bodyFromText("Cambiado") })
        .where(one),
    ).rejects.toMatchObject(rejected("P0001"));
    await expect(
      db.delete(workingCopyRevisions).where(one),
    ).rejects.toMatchObject(rejected("P0001"));
    expect(await savedRevisions(pdf)).toMatchObject([row]);
  });
});
