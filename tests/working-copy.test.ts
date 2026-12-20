import { expect, it } from "vitest";
import { bodyFromText, plainText, univerBody } from "../src/shared/univer";
import { workingCopyBody, workingCopyWrite } from "../src/shared/working-copy";

it("keeps a whole published document in Univer beyond the chat draft limit", () => {
  const text = Array.from(
    { length: 62 },
    (_, n) => "Página " + (n + 1) + "\n" + "Cláusula. ".repeat(260),
  ).join("\n\n");
  const body = bodyFromText(text);
  body.textRuns = [{ st: 0, ed: 6, ts: { bl: 1 } }];
  const write = workingCopyWrite.parse({ baseRevision: 0, document: body });
  expect(plainText(write.document)).toBe(text);
  expect(write.document.textRuns).toEqual(body.textRuns);
  expect(univerBody.safeParse(body).success).toBe(false);
});

it("validates rich text and rejects unsupported media and broken ranges", () => {
  const body = bodyFromText("Texto");
  for (const change of [
    { tables: [{}] },
    { customBlocks: [{}] },
    { sectionBreaks: [] },
    { paragraphs: [] },
    { dataStream: "Texto\0\r\n" },
    { textRuns: [{ st: 0, ed: 9 }] },
  ])
    expect(workingCopyBody.safeParse({ ...body, ...change }).success).toBe(
      false,
    );
  expect(
    workingCopyBody.safeParse(bodyFromText("a".repeat(1000000))).success,
  ).toBe(false);
});
