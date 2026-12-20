import { expect, it } from "vitest";
import { recentCitations } from "../src/server/files";
import type { Source } from "../src/shared/contracts";

const pages = Array.from(
  { length: 10 },
  (_, i) => "Plazo de " + (i + 1) + " meses.",
);
const file = { id: "a", name: "Actual.pdf", pages };
const source = (page: number): Source => ({
  attachmentId: file.id,
  name: "Nombre previo.pdf",
  page,
  quote: pages[page - 1],
});
const reply = (...sources: Source[]) => ({
  role: "assistant" as const,
  sources,
});

it("omits previous citations when their pages are no longer available", () => {
  expect(recentCitations([reply(source(2))], [])).toEqual([]);
  expect(
    recentCitations([reply(source(2))], [{ ...file, pages: ["Otra página"] }]),
  ).toEqual([]);
  expect(
    recentCitations([reply({ ...source(2), quote: "9 meses." })], [file]),
  ).toEqual([]);
});

it("limits excerpts to the latest cited answer and only sends verifiable content", () => {
  const recent = recentCitations(
    [
      { role: "user", sources: [source(9)] },
      reply(),
      reply(...pages.map((_, i) => source(i + 1))),
      reply(source(10)),
    ],
    [file],
  );
  expect(recent).toEqual(
    pages
      .slice(0, 8)
      .map((quote, i) => ({ attachmentId: "a", page: i + 1, quote })),
  );
  expect(recentCitations([], [file])).toEqual([]);
});
