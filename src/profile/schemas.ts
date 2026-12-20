import { z } from "zod";
import type { AgentId, SubagentId } from "../shared/agents";
import type { DocumentText } from "../shared/contracts";

// Set by the engine for every call. Tools never take the caller or the
// conversation from model arguments.
export type Caller = { agent: AgentId; subagent: SubagentId | null };
export type Conversation = { id: string; ownerId: string };
// A call a tool makes to the model provider, with what it cost.
export type Paid<T> = {
  value: T;
  usage: { input_tokens: number; output_tokens: number };
  feeUsd: number;
};
// Runs a billed call within the turn's budget and adds its cost to the turn.
// A subject (`key`) gets at most `limit` calls per turn; past it, null.
export type PaidCalls = {
  run<T>(
    key: string,
    limit: number,
    call: () => Promise<Paid<T>>,
  ): Promise<T | null>;
};
export const noPaidCalls: PaidCalls = { run: async () => null };
export type ToolContext = {
  runId?: string;
  signal: AbortSignal;
  caller: Caller;
  conversation: Conversation;
  files: DocumentText[];
  paid: PaidCalls;
};
export type ToolSpec = {
  name: string;
  description: string;
  input: z.ZodObject;
  run: (args: unknown, context: ToolContext) => Promise<unknown>;
};
export function defineTool<I extends z.ZodObject, O extends z.ZodType>(spec: {
  name: string;
  description: string;
  input: I;
  output: O;
  execute: (input: z.output<I>, context: ToolContext) => Promise<z.input<O>>;
}) {
  return {
    ...spec,
    async run(args: unknown, context: ToolContext) {
      context.signal.throwIfAborted();
      return spec.output.parse(
        await spec.execute(spec.input.parse(args), context),
      );
    },
  };
}
