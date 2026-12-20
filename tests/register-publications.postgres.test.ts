import { execFileSync } from "node:child_process";
import { afterAll, beforeAll, expect, it } from "vitest";
import { user } from "../src/server/auth-schema";
import { db } from "../src/server/db";
import { readThread } from "../src/server/store";
import {
  publicationManifest,
  registerPublications,
} from "../src/server/register-publications";
import { DEMO_BUYER } from "../src/tenders/demo";
import { sentBeforeReviews } from "./historical-offer";
import { importedFiles } from "./published-import";

beforeAll(() => {
  execFileSync("node_modules/.bin/tsx", ["scripts/seed-demo.ts"]);
});

afterAll(() => db.$client.end());

async function prepared() {
  const id = crypto.randomUUID();
  await db.insert(user).values({
    id,
    role: "supplier",
    name: "Proveedor de prueba",
    email: id + "@example.invalid",
  });
  return importedFiles(id);
}

async function publishedTitles(id: string) {
  const { files } = await readThread(id);
  return files.flatMap((file) => file.publishedTitle ?? []).sort();
}

it("registers only the specified originals and preserves the same labels on retry", async () => {
  const manifest = await prepared();
  const { conversationId, documents } = manifest;
  expect(publicationManifest.parse(manifest)).toEqual(manifest);
  await registerPublications(manifest);
  await registerPublications(manifest);
  expect(await publishedTitles(conversationId)).toEqual([
    "Bases de la licitación",
    "Formularios y anexos",
  ]);
  const { files } = await readThread(conversationId);
  expect(
    files.find((file) => file.originalId === documents[0].attachmentId)
      ?.publishedSection,
  ).toBe("bases");
  expect(
    files.find((file) => file.originalId === documents[1].attachmentId)
      ?.publishedSection,
  ).toBe("annexes");
  const other = files.find(
    (file) => file.name === "Respaldo de la empresa.pdf",
  );
  if (!other?.originalId) throw new Error("Missing test attachment");
  await expect(
    registerPublications({
      ...manifest,
      documents: [
        {
          ...documents[0],
          attachmentId: other.originalId,
          pageCount: 1,
          originalSha256: "c".repeat(64),
        },
      ],
    }),
  ).rejects.toThrow("Ya hay un PDF de bases");
  await expect(
    registerPublications({
      ...manifest,
      documents: [{ ...documents[0], section: "annexes" }],
    }),
  ).rejects.toThrow();
  await expect(
    registerPublications({
      ...manifest,
      documents: [{ ...documents[0], title: "Otro documento" }],
    }),
  ).rejects.toThrow();
  expect(await publishedTitles(conversationId)).toContain(documents[0].title);
});

it("refuses a mixed or incomplete import without registering any of it", async () => {
  const first = await prepared();
  const second = await prepared();
  const [pdf, word] = first.documents;
  for (const change of [
    { offerId: second.offerId },
    { tenderId: crypto.randomUUID() },
    { conversationId: second.conversationId },
    { requestId: second.requestId },
    { documents: [pdf, second.documents[1]] },
    { documents: [{ ...word, section: "bases" as const }] },
    { documents: [pdf, { ...word, pageCount: 1 }] },
    { documents: [pdf, { ...word, originalSha256: pdf.originalSha256 }] },
  ]) {
    await expect(
      registerPublications({ ...first, ...change }),
    ).rejects.toThrow();
  }
  expect(await publishedTitles(first.conversationId)).toEqual([]);
  expect(await publishedTitles(second.conversationId)).toEqual([]);
  expect(
    publicationManifest.safeParse({ ...first, documents: [pdf, pdf] }).success,
  ).toBe(false);
});

it("keeps the import private to an active supplier offer", async () => {
  const sent = await prepared();
  await sentBeforeReviews(sent.offerId);
  await expect(registerPublications(sent)).rejects.toThrow();
  expect(await publishedTitles(sent.conversationId)).toEqual([]);

  const buyer = await importedFiles(DEMO_BUYER.id);
  await expect(registerPublications(buyer)).rejects.toThrow();
  expect(await publishedTitles(buyer.conversationId)).toEqual([]);
});
