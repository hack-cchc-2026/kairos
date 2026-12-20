import { expect, it, vi } from "vitest";
import { extractPages, verifySources } from "../src/server/files";
import { runTurn } from "../src/server/agent";
import { profiles, defineTool } from "../src/profile";
import { paidCalls } from "../src/server/paid";
import { RunTrace } from "../src/server/trace";
import { toBody } from "../src/server/document-content";
import { plainText } from "../src/shared/univer";
const profile = profiles.kai;
const caller = { agent: "kai", subagent: null } as const;
const paid = paidCalls(
  new RunTrace("run", "kai", "gpt-test"),
  undefined,
  "kai",
  new Map(),
);
import { z } from "zod";
it("matches only references on the right page in authorized material", () => {
  const file = {
    id: "doc",
    name: "program.txt",
    pages: ["First", "Sala  Norte"],
  };
  const source = { attachmentId: "doc", page: 2, quote: "Sala Norte" };
  expect(
    verifySources(
      [source, { ...source, page: 1 }, { ...source, attachmentId: "other" }],
      [file],
    ),
  ).toEqual([{ ...source, name: file.name }]);
});
it("rejects binary content disguised as text", async () => {
  await expect(
    extractPages(new File([new Uint8Array([0, 255])], "x.txt"), profile.limits),
  ).rejects.toThrow();
});
const conversation = { id: "c", ownerId: "u" };
it("supports a typed specialization without registering it globally", async () => {
  const convert = defineTool({
    name: "convertLength",
    description: "Meters to centimeters",
    input: z.object({ meters: z.number() }),
    output: z.number(),
    execute: async ({ meters }) => meters * 100,
  });
  expect(profile.tools).not.toContain(convert);
  expect(
    await convert.run(
      { meters: 2 },
      {
        signal: AbortSignal.timeout(100),
        caller,
        conversation,
        files: [],
        paid,
      },
    ),
  ).toBe(200);
  await expect(
    convert.run(
      { meters: "2" },
      {
        signal: AbortSignal.timeout(100),
        caller,
        conversation,
        files: [],
        paid,
      },
    ),
  ).rejects.toThrow();
});
it("preserves manual edits in demo mode", async () => {
  const document = toBody([
    { style: "heading1", runs: [{ text: "Original", bold: true }] },
  ]);
  const result = await runTurn(
    {
      conversationId: "c",
      ownerId: "u",
      text: "Agregar las 17",
      history: [],
      files: [],
      artifact: {
        title: "My title",
        document,
        revision: 2,
        documentId: "a",
        author: "user",
        createdAt: "2026-12-18T12:00:00.000Z",
      },
    },
    profile,
    AbortSignal.timeout(5000),
    () => {},
    "demo",
  );
  const revised = result.draft?.document ?? document;
  expect(result.draft?.title).toEqual("My title");
  expect(plainText(revised)).toBe("Original\nAgregar las 17");
  expect(revised.paragraphs[0]).toEqual(document.paragraphs[0]);
  expect(revised.textRuns).toEqual(document.textRuns);
});
const ask = (text: string) => ({
  conversationId: "c",
  ownerId: "u",
  text,
  history: [],
  files: [],
  artifact: null,
});
it.each(["kai", "bob"] as const)(
  "%s writes an editable document when asked for one in demo mode",
  async (agent) => {
    const result = await runTurn(
      ask("Genera un documento editable"),
      profiles[agent],
      AbortSignal.timeout(3000),
      () => {},
      "demo",
    );
    expect(result.text).toBe("Borrador de prueba guardado.");
    expect(result.draft && plainText(result.draft.document)).toBe(
      "Genera un documento editable",
    );
  },
);
it("routes a document request before the scripted demo and keeps the Oferta flow", async () => {
  const scripted = vi.fn(async () => ({ text: "Oferta", refs: [] }));
  const bob = { ...profiles.bob, demo: scripted };
  const run = (text: string) =>
    runTurn(ask(text), bob, AbortSignal.timeout(3000), () => {}, "demo");
  const document = await run("genera un documento editable");
  expect(document.draft).toBeDefined();
  expect(scripted).not.toHaveBeenCalled();
  const offer = await run("Prepara el borrador de la oferta.");
  expect(offer).toEqual({ text: "Bob · Modo de prueba · Oferta", refs: [] });
  expect(scripted).toHaveBeenCalledOnce();
});
it("keeps demo attachment metadata and draft text together", async () => {
  const file = { id: "note", name: "note.txt", pages: ["A page"] };
  const result = await runTurn(
    {
      conversationId: "c",
      ownerId: "u",
      text: "draft",
      history: [],
      files: [file],
      artifact: null,
    },
    profile,
    AbortSignal.timeout(3000),
    () => {},
    "demo",
  );
  expect(result.refs).toEqual([
    { attachmentId: "note", page: 1, quote: "A page" },
  ]);
  expect(result.draft && plainText(result.draft.document)).toBe("A page");
});
it("supports a plain conversation in the demo", async () => {
  const reply = await runTurn(
    {
      conversationId: "c",
      ownerId: "u",
      text: "Hi",
      history: [],
      files: [],
      artifact: null,
    },
    profile,
    AbortSignal.timeout(3000),
    () => {},
    "demo",
  );
  expect(reply.text).toBe("KAI · Modo de prueba · Hi");
  expect(reply.draft).toBeUndefined();
});
