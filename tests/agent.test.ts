import { expect, it } from "vitest";
import { extractPages, verifySources } from "../src/server/files";
import { runTurn } from "../src/server/agent";
import { profile, defineTool } from "../src/profile";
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
it("supports a typed specialization without registering it globally", async () => {
  const convert = defineTool({
    name: "convertLength",
    description: "Meters to centimeters",
    input: z.object({ meters: z.number() }),
    output: z.number(),
    execute: async ({ meters }) => meters * 100,
  });
  expect(profile.tools).not.toContain(convert);
  expect(await convert.run({ meters: 2 }, AbortSignal.timeout(100))).toBe(200);
  await expect(
    convert.run({ meters: "2" }, AbortSignal.timeout(100)),
  ).rejects.toThrow();
});
it("preserves manual edits in demo mode", async () => {
  const result = await runTurn(
    {
      text: "Agregar las 17",
      history: [],
      files: [],
      artifact: {
        title: "My title",
        body: "Original",
        revision: 2,
        documentId: "a",
      },
    },
    profile,
    AbortSignal.timeout(5000),
    () => {},
    "demo",
  );
  expect(result.draft?.title).toEqual("My title");
  expect(result.draft?.body).toContain("Original");
});
it("keeps demo attachment metadata and draft text together", async () => {
  const file = { id: "note", name: "note.txt", pages: ["A page"] };
  const result = await runTurn(
    { text: "draft", history: [], files: [file], artifact: null },
    profile,
    AbortSignal.timeout(3000),
    () => {},
    "demo",
  );
  expect(result.refs).toEqual([
    { attachmentId: "note", page: 1, quote: "A page" },
  ]);
  expect(result.draft?.body).toEqual("A page");
});
it("supports a plain conversation in the demo", async () => {
  const reply = await runTurn(
    { text: "Hi", history: [], files: [], artifact: null },
    profile,
    AbortSignal.timeout(3000),
    () => {},
    "demo",
  );
  expect(reply.text).toContain("Hi");
  expect(reply.draft).toBeUndefined();
});
