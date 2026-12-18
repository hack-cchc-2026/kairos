import { z } from "zod";

const positive = z.int().positive();
const limits = z
  .strictObject({
    maxFiles: positive.default(3),
    maxFileMiB: positive.default(5),
    maxPdfPages: positive.default(50),
    maxFileChars: positive.default(250_000),
    maxMessageChars: positive.default(8_000),
    maxReadChars: positive.default(8_000),
    maxModelCalls: positive.default(6),
    maxToolCalls: positive.default(10),
    timeoutMs: positive.max(2_147_483_647).default(90_000),
    maxOutputTokens: positive.default(4_096),
  })
  .readonly();

export type AgentLimits = z.output<typeof limits>;
export type ComposerLimits = Pick<
  AgentLimits,
  "maxFiles" | "maxFileMiB" | "maxMessageChars"
>;

export function defineLimits(overrides: z.input<typeof limits> = {}) {
  return limits.parse(overrides);
}
