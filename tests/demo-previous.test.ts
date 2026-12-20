import { describe, expect, it } from "vitest";
import { z } from "zod";
import { verifySources } from "../src/server/files";
import { demoTender } from "../src/tenders/demo";
import {
  citedData,
  previous,
  SYNTHETIC_NOTICE,
} from "../src/tenders/demo-previous";
import { tenderParts } from "../src/tenders/schema";
import { readPreviousTender } from "./previous-tender";

const branch = z.union([
  z.array(z.unknown()),
  z.record(z.string(), z.unknown()),
]);

const shown = z.union([
  z.number().transform((value) => [value.toLocaleString("es-CL")]),
  z.iso.date().transform((value) => [value.split("-").reverse().join("-")]),
  z.enum(["awarded", "revoked"]).transform(() => []),
  z.string().transform((value) => [value]),
  z.boolean().transform(() => []),
]);

function leaves(value: unknown, path: string): [string, unknown][] {
  const node = branch.safeParse(value);

  if (!node.success) return [[path, value]];

  return Object.entries(node.data).flatMap(([key, child]) =>
    key === "id" ? [] : leaves(child, path + "." + key),
  );
}

describe("the synthetic PDFs of the previous tender 2345-96-LR26", () => {
  it("state on every page that they are a synthetic test document", async () => {
    const files = await readPreviousTender();

    expect(files).toHaveLength(4);

    for (const file of files) {
      expect(file.name).toContain("(sintético)");

      for (const page of file.pages)
        expect(page.replace(/\s+/g, " ")).toContain(SYNTHETIC_NOTICE);
    }
  });

  it("put each datum of the four reconstructed parts on one known page", async () => {
    const files = await readPreviousTender();
    const data = citedData(files.map((file) => file.id));
    const expected = Object.entries(previous).flatMap(([part, value]) =>
      leaves(value, part),
    );

    expect(data.map(({ path, value }) => [path, value]).sort()).toEqual(
      expected.sort(),
    );
    expect(
      verifySources(
        data.map((datum) => datum.citation),
        files,
      ),
    ).toHaveLength(data.length);

    for (const { value, citation } of data)
      for (const form of shown.parse(value))
        expect(citation.quote).toContain(form);
  });

  it("agree with the demo tender and with the tender schema", () => {
    const { forumQuestions, bases, annexes, criteria, schedule } =
      previous.previousTender;

    expect(forumQuestions).toHaveLength(2);
    expect(previous.previousTender).toEqual({
      ...demoTender.previousTender,
      forumQuestions,
      bases,
      annexes,
      criteria,
      schedule,
    });
    expect(bases.technical.map(({ text }) => text)).toEqual(
      demoTender.bases.technical.map(({ text }) => text),
    );
    expect(criteria.map(({ weight }) => weight)).toEqual(
      demoTender.criteria.items.map(({ weight }) => weight),
    );
    expect(previous.requirement).toEqual(demoTender.requirement);
    expect(
      previous.items.map(({ id, unit, quantity }) => ({ id, unit, quantity })),
    ).toEqual(
      demoTender.items.map(({ id, unit, quantity }) => ({
        id,
        unit,
        quantity,
      })),
    );

    for (const part of [
      "requirement",
      "previousTender",
      "general",
      "items",
    ] as const)
      expect(tenderParts[part].safeParse(previous[part]).success).toBe(true);
  });
});
