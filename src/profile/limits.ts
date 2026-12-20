import { z } from "zod";

const positive = z.int().positive();
const limits = z
  .strictObject({
    maxFiles: positive.default(3),
    maxFileMiB: positive.default(5),
    maxPdfPages: positive.default(50),
    maxFileChars: positive.default(250000),
    maxMessageChars: positive.default(8000),
    maxReadChars: positive.default(8000),
    maxModelCalls: positive.default(6),
    maxToolCalls: positive.default(10),
    timeoutMs: positive.max(2147483647).default(90000),
    maxOutputTokens: positive.default(4096),
  })
  .readonly();
const subagentLimits = z
  .strictObject({
    maxModelCalls: positive.default(6),
    maxToolCalls: positive.default(10),
  })
  .readonly();

export type AgentLimits = z.output<typeof limits>;
export type SubagentLimits = z.output<typeof subagentLimits>;
export type ComposerLimits = Pick<
  AgentLimits,
  "maxFiles" | "maxFileMiB" | "maxMessageChars"
>;

export function defineLimits(overrides: z.input<typeof limits> = {}) {
  return limits.parse(overrides);
}
export function defineSubagentLimits(
  overrides: z.input<typeof subagentLimits> = {},
) {
  return subagentLimits.parse(overrides);
}
