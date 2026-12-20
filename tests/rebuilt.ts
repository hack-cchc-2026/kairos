import { expect } from "vitest";
import { previous } from "../src/tenders/demo-previous";

export const toConfirm = {
  pending: {
    role: "procurement",
    reason: expect.stringMatching(/^Confirma el monto: el PDF «/),
  },
};

export const rebuiltPrevious = {
  ...previous.previousTender,
  estimatedAmount: toConfirm,
  awardedAmount: toConfirm,
  unitAmounts: toConfirm,
};
