import { expect, it } from "vitest";
import { kai } from "../src/profile/kai";
import { noPaidCalls } from "../src/profile/schemas";
import {
  historyAnalyst,
  reconstructTender,
} from "../src/profile/kai/history-analyst";
import { registerNeed } from "../src/profile/kai/tender";
import { defineSubagentLimits } from "../src/profile/limits";

it("asks the analyst to reuse labelled facts and send only additional evidence", () => {
  const instructions = historyAnalyst.instructions.replace(/\s+/g, " ");

  expect(Object.keys(reconstructTender.input.shape)).toEqual([
    "facts",
    "includeStatedFacts",
  ]);
  expect(instructions).toContain(
    "call reconstructTender once with includeStatedFacts set to true",
  );
  expect(instructions).not.toMatch(/reconstructTender[^.]*\bneed\b/);
});

it("refuses a call whose fact names no datum of the Ficha before it reads or writes anything", async () => {
  await expect(
    reconstructTender.run(
      {
        facts: [
          {
            path: "items.description",
            value: "Limpieza de quebradas",
            citation: { attachmentId: "a", page: 1, quote: "Limpieza" },
          },
        ],
      },
      {
        signal: AbortSignal.timeout(1000),
        caller: { agent: "kai", subagent: "history-analyst" },
        conversation: { id: crypto.randomUUID(), ownerId: crypto.randomUUID() },
        files: [],
        paid: noPaidCalls,
      },
    ),
  ).rejects.toMatchObject({
    issues: [
      {
        path: ["facts", 0, "path"],
        message: expect.stringContaining("no nombra un dato de la Ficha"),
      },
    ],
  });
});

it("tells the history-analyst, in its instructions and in the tool, that a document stating no tender code or another one anywhere gives no fact", () => {
  const said = (text: string) => text.replace(/\s+/g, " ");

  expect(said(historyAnalyst.instructions)).toContain(
    "A document that states no tender code gives no fact",
  );
  expect(said(reconstructTender.description)).toContain(
    "A document that states no tender code gives no fact",
  );

  for (const text of [
    historyAnalyst.instructions,
    reconstructTender.description,
  ])
    expect(said(text)).toContain(
      "neither does a document that states another code anywhere",
    );
});

it("tells the history-analyst, in its instructions and in the tool, to show each quoted amount for Abastecimiento to confirm and never to certify one", () => {
  const said = (text: string) => text.replace(/\s+/g, " ");

  for (const text of [
    historyAnalyst.instructions,
    reconstructTender.description,
  ])
    expect(said(text)).toContain(
      "Show the quoted amount, ask Abastecimiento to confirm it and never certify an amount yourself.",
    );
});

it("tells KAI to register each amount the person confirms in the need and never to confirm one itself", () => {
  const said = (text: string) => text.replace(/\s+/g, " ");

  expect(said(kai.instructions)).toContain(
    "register the full need again with that amount under confirmed",
  );
  expect(said(kai.instructions)).toContain(
    "as its quote, the exact words of the person's message that state it and no other number",
  );
  expect(said(kai.instructions)).toContain(
    "Never confirm an amount the person did not state.",
  );
  expect(said(registerNeed.description)).toContain(
    "the exact words of the person's own message in this conversation that state that amount and no other number",
  );
  expect(said(registerNeed.description)).toContain(
    "under confirmed each amount of the previous tender the person confirmed or corrected",
  );
  expect(Object.keys(registerNeed.input.shape)).toContain("confirmed");
});

it("bounds the rebuild to one reconstructTender call and one delegation per reply", () => {
  const analyst = historyAnalyst.instructions.replace(/\s+/g, " ");
  const instructions = kai.instructions.replace(/\s+/g, " ");

  expect(analyst).not.toMatch(/call reconstructTender again/);
  expect(analyst).toContain("Never call reconstructTender a second time");
  expect(instructions).toContain(
    "In one reply, call registerNeed at most once, delegate to history-analyst at most once and call readTender at most once after each of them",
  );
});

it("caps the page reads because the server reads the labelled statements itself", () => {
  const analyst = historyAnalyst.instructions.replace(/\s+/g, " ");

  expect(analyst).toContain(
    "Use at most 6 calls of readPages and searchPages in all, the required general data first",
  );
  expect(historyAnalyst.limits).toEqual(
    defineSubagentLimits({ maxModelCalls: 16, maxToolCalls: 24 }),
  );
});
