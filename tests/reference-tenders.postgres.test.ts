import "dotenv/config";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { user } from "../src/server/auth-schema";
import { db } from "../src/server/db";
import {
  attachmentPages,
  attachments,
  conversations,
} from "../src/server/schema";
import {
  listReferenceTenders,
  referenceDocuments,
} from "../src/server/reference-store";
import { admit, complete, context, readThread } from "../src/server/store";

const person = (role: "buyer" | "supplier") => ({
  id: crypto.randomUUID(),
  name: "Cuenta de prueba",
  email: crypto.randomUUID() + "@example.invalid",
  role,
});
const buyer = person("buyer");
const stranger = person("buyer");
const code = "2345-96-LR26";

beforeAll(async () => {
  await db.insert(user).values([buyer, stranger]);
});
afterAll(() => db.$client.end());

async function chat(userId: string) {
  const [row] = await db
    .insert(conversations)
    .values({ userId })
    .returning({ id: conversations.id });
  return row.id;
}
type Source = { name: string; pages: string[] };
// A conversation that already read these files, like the ones loaded for the demo.
async function loaded(userId: string, files: Source[]) {
  const id = await chat(userId);
  const turn = await admit(
    id,
    {
      requestId: crypto.randomUUID(),
      inputHash: crypto.randomUUID(),
      text: "Antecedentes",
      model: "demo",
      timeoutMs: 60000,
    },
    files.map((file) => ({ ...file, id: crypto.randomUUID() })),
  );
  if (turn.duplicate) throw new Error("Turno repetido.");
  await complete(turn.message, {
    text: "Listo.",
    sources: [],
    usage: { input: 0, output: 0 },
    costUsd: 0,
    base: null,
  });
  return id;
}
const bases = {
  name: "Bases-visadas-" + code + "-texto.pdf",
  pages: ["Bases página 1", "Bases página 2"],
};
const expediente = {
  name: "Expediente-" + code + "-texto.pdf",
  pages: ["Expediente página 1"],
};
const unrelated = { name: "prueba-pasarela.pdf", pages: ["Datos ficticios"] };

it("lists a registered tender once with every distinct document of the account", async () => {
  await loaded(buyer.id, [bases, expediente, unrelated]);
  await loaded(buyer.id, [bases, expediente]);
  await loaded(stranger.id, [
    { name: "Anexo-" + code + ".pdf", pages: ["Ajeno"] },
  ]);

  const tenders = await listReferenceTenders(buyer.id);

  expect(tenders).toHaveLength(1);
  expect(tenders[0]).toMatchObject({
    code,
    title: "Servicio de limpieza de quebradas de la comuna de Las Condes",
  });
  expect(tenders[0].documents).toEqual([
    { name: bases.name, pages: 2 },
    { name: expediente.name, pages: 1 },
  ]);
});

it("lists nothing for an account that never loaded the tender", async () => {
  const other = person("buyer");
  await db.insert(user).values(other);

  expect(await listReferenceTenders(other.id)).toEqual([]);
});

it("lists and copies only complete codes, ignoring case and filename separators", async () => {
  const owner = person("buyer");
  await db.insert(user).values(owner);
  const target = {
    ownerId: owner.id,
    conversationId: await chat(owner.id),
    code,
  } satisfies Parameters<typeof referenceDocuments>[0];
  await loaded(
    owner.id,
    ["12345-96-LR26", "A2345-96-LR26", "2345-96-LR260", "2345-96-LR26A"].map(
      (other) => ({ name: `Bases-${other}.pdf`, pages: ["Otra licitación"] }),
    ),
  );

  expect(await listReferenceTenders(owner.id)).toEqual([]);
  expect(await referenceDocuments(target)).toEqual([]);

  const matching = [
    bases,
    { name: "Anexo_2345-96-lr26_final.pdf", pages: ["Anexo"] },
    { name: "Acta (2345-96-LR26).pdf", pages: ["Acta"] },
    { name: "2345-96-LR26.pdf", pages: ["Ficha"] },
  ];
  await loaded(owner.id, matching);

  const [listed] = await listReferenceTenders(owner.id);
  expect(listed.documents.sort(byName)).toEqual(
    matching
      .map(({ name, pages }) => ({ name, pages: pages.length }))
      .sort(byName),
  );
  const copied = await referenceDocuments(target);
  expect(copied.sort(byName)).toMatchObject(matching.sort(byName));
});

it("copies the pages of every document into the new conversation's first turn", async () => {
  const owner = person("buyer");
  await db.insert(user).values(owner);
  await loaded(owner.id, [bases, expediente, unrelated]);
  const fresh = await chat(owner.id);

  const copied = await referenceDocuments({
    ownerId: owner.id,
    conversationId: fresh,
    code,
  });
  const turn = await admit(
    fresh,
    {
      requestId: crypto.randomUUID(),
      inputHash: crypto.randomUUID(),
      text: "Quiero partir de la licitación " + code,
      model: "demo",
      timeoutMs: 60000,
    },
    copied,
  );

  expect(turn.duplicate).toBe(false);
  const { files } = await context(fresh);
  expect(
    files.map(({ name, pages }) => ({ name, pages })).sort(byName),
  ).toEqual([bases, expediente].sort(byName));
  const sources = await db.select().from(attachments);
  expect(new Set(sources.map(({ id }) => id)).size).toBe(sources.length);
  expect(
    sources.filter(({ conversationId }) => conversationId === fresh),
  ).toHaveLength(2);
  expect(await db.select().from(attachmentPages)).not.toHaveLength(0);
});

it("never copies a document the conversation already holds", async () => {
  const owner = person("buyer");
  await db.insert(user).values(owner);
  await loaded(owner.id, [bases, expediente]);
  const fresh = await loaded(owner.id, [bases]);

  const copied = await referenceDocuments({
    ownerId: owner.id,
    conversationId: fresh,
    code,
  });

  expect(copied.map(({ name }) => name)).toEqual([expediente.name]);
});

it("copies nothing from another account", async () => {
  const owner = person("buyer");
  await db.insert(user).values(owner);
  const fresh = await chat(owner.id);

  expect(
    await referenceDocuments({
      ownerId: owner.id,
      conversationId: fresh,
      code,
    }),
  ).toEqual([]);
});

function byName(a: { name: string }, b: { name: string }) {
  return a.name.localeCompare(b.name);
}

it("keeps the registered PDF tied to its original across successive copies", async () => {
  const owner = person("buyer");
  await db.insert(user).values(owner);
  const source = await loaded(owner.id, [bases]);
  const [original] = await db
    .update(attachments)
    .set({ originalSha256: "a".repeat(64) })
    .where(eq(attachments.conversationId, source))
    .returning({ id: attachments.id });

  for (let index = 0; index < 2; index++) {
    const fresh = await chat(owner.id);
    const files = await referenceDocuments({
      ownerId: owner.id,
      conversationId: fresh,
      code,
    });
    await admit(
      fresh,
      {
        requestId: crypto.randomUUID(),
        inputHash: crypto.randomUUID(),
        text: "Usa esta licitación",
        model: "demo",
        timeoutMs: 60000,
      },
      files,
    );

    expect((await readThread(fresh)).files).toMatchObject([
      {
        originalId: null,
        pdfSource: {
          attachmentId: original.id,
          conversationId: source,
          localId: files[0].id,
        },
      },
    ]);
  }
});
