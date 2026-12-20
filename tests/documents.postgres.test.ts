import "dotenv/config";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { user } from "../src/server/auth-schema";
import { db } from "../src/server/db";
import { toBody } from "../src/server/document-content";
import { artifacts, conversations } from "../src/server/schema";
import { admit, complete, readThread, saveRevision } from "../src/server/store";
import { bodyFromText, plainText } from "../src/shared/univer";

const owner = {
  id: crypto.randomUUID(),
  name: "Cuenta de prueba",
  email: crypto.randomUUID() + "@example.invalid",
  role: "buyer" as const,
};
beforeAll(async () => {
  await db.insert(user).values(owner);
});
afterAll(() => db.$client.end());

const conversation = async () => {
  const [row] = await db
    .insert(conversations)
    .values({ userId: owner.id })
    .returning({ id: conversations.id });
  return row.id;
};
const plazo = toBody([
  { style: "heading1", runs: [{ text: "Plazo" }] },
  { runs: [{ text: "30 días", bold: true }, { text: " corridos." }] },
]);
async function drafted(chat: string) {
  const admitted = await admit(
    chat,
    {
      requestId: crypto.randomUUID(),
      inputHash: crypto.randomUUID(),
      text: "Genera un documento editable",
      model: "demo",
      timeoutMs: 60000,
    },
    [],
  );
  if (admitted.duplicate) throw new Error("Turno repetido.");
  await complete(admitted.message, {
    text: "Listo.",
    sources: [],
    usage: { input: 0, output: 0 },
    costUsd: 0,
    draft: { title: "Plazo", document: plazo },
    base: admitted.artifact,
  });
  const { artifact } = await readThread(chat);
  if (!artifact) throw new Error("Sin documento.");
  return artifact;
}
async function legacy(chat: string, body: string) {
  const documentId = crypto.randomUUID();
  await db.execute(sql`
    insert into artifacts (conversation_id, document_id, revision, author, title, body)
    values (${chat}, ${documentId}, 1, 'user', 'Bases', ${body})`);
  return documentId;
}

it("stores the assistant's Univer document and gives the person the same document", async () => {
  const chat = await conversation();
  const artifact = await drafted(chat);

  expect(artifact).toEqual({
    documentId: expect.any(String),
    revision: 1,
    author: "assistant",
    createdAt: expect.any(String),
    title: "Plazo",
    document: plazo,
  });
  const [row] = await db
    .select({ schemaVersion: artifacts.schemaVersion, body: artifacts.body })
    .from(artifacts)
    .where(eq(artifacts.conversationId, chat));
  expect(row).toEqual({ schemaVersion: 2, body: "Plazo\n30 días corridos." });
});

it("saves the person's revision on the latest one and refuses a stale or foreign base", async () => {
  const chat = await conversation();
  const { documentId } = await drafted(chat);
  const edited = toBody([{ runs: [{ text: "45 días", italic: true }] }], plazo);
  const value = { title: "Plazo revisado", document: edited };

  expect(await saveRevision(chat, documentId, 1, value)).toEqual({
    documentId,
    revision: 2,
    author: "user",
    createdAt: expect.any(String),
    ...value,
  });
  expect((await readThread(chat)).artifact?.document).toEqual(edited);
  await expect(saveRevision(chat, documentId, 1, value)).rejects.toMatchObject({
    status: 409,
  });
  await expect(
    saveRevision(chat, crypto.randomUUID(), 2, value),
  ).rejects.toMatchObject({ status: 404 });
  await expect(
    saveRevision(await conversation(), documentId, 2, value),
  ).rejects.toMatchObject({ status: 404 });
});

it("reads a revision saved as plain text and lets the person continue it in Univer Docs", async () => {
  const chat = await conversation();
  const documentId = await legacy(chat, "Línea 1\nLínea 2");

  const { artifact } = await readThread(chat);
  expect(artifact?.document).toEqual(bodyFromText("Línea 1\nLínea 2"));
  expect(plainText(artifact?.document ?? plazo)).toBe("Línea 1\nLínea 2");
  const saved = await saveRevision(chat, documentId, 1, {
    title: "Bases",
    document: plazo,
  });
  expect(saved.revision).toBe(2);
  expect((await readThread(chat)).artifact?.document).toEqual(plazo);
});

it("refuses rows whose format and columns disagree", async () => {
  const chat = await conversation();
  const insert = (version: number, document: string | null) =>
    db.execute(sql`
      insert into artifacts (conversation_id, document_id, revision, author, title, body, schema_version, document)
      values (${chat}, ${crypto.randomUUID()}, 1, 'user', 'Bases', 'texto', ${version}, ${document}::jsonb)`);

  await expect(insert(2, null)).rejects.toThrow();
  await expect(insert(1, JSON.stringify(plazo))).rejects.toThrow();
  await expect(insert(3, JSON.stringify(plazo))).rejects.toThrow();
  await expect(insert(2, JSON.stringify(plazo))).resolves.toBeDefined();
});
