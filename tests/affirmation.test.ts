import { expect, it } from "vitest";
import { affirms } from "../src/tenders/affirmation";

it("does not affirm an amount the message never states", () => {
  expect(affirms("Confirmo los montos.", 234892700)).toBe(false);
});

it("reads an amount right after a sentence end in its own sentence", () => {
  expect(affirms("Confirmo.$234.892.700 no.", 234892700)).toBe(false);
  expect(affirms("No.$234.892.700 confirmo.", 234892700)).toBe(true);
});
