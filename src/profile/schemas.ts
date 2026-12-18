import { z } from "zod";
export type ToolSpec = {
  name: string;
  description: string;
  input: z.ZodObject;
  run: (args: unknown, signal: AbortSignal) => Promise<unknown>;
};
export function defineTool<I extends z.ZodObject, O extends z.ZodType>(spec: {
  name: string;
  description: string;
  input: I;
  output: O;
  execute: (input: z.output<I>, signal: AbortSignal) => Promise<z.input<O>>;
}) {
  return {
    ...spec,
    async run(args: unknown, signal: AbortSignal) {
      signal.throwIfAborted();
      return spec.output.parse(
        await spec.execute(spec.input.parse(args), signal),
      );
    },
  };
}
