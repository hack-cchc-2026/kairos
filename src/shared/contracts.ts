import { z } from "zod";
export const citation = z.object({
  attachmentId: z.string(),
  page: z.number().int().positive(),
  quote: z.string().trim().min(1).max(500),
});
export const draft = z.object({
  title: z.string().trim().min(1).max(180),
  body: z.string().trim().min(1).max(50000),
});
export const edit = draft.extend({ baseRevision: z.number().int().positive() });
export const event = z.discriminatedUnion("type", [
  z.object({ type: z.literal("started"), messageId: z.string() }),
  z.object({ type: z.literal("activity"), label: z.string() }),
  z.object({ type: z.literal("delta"), text: z.string() }),
  z.object({ type: z.literal("failed"), message: z.string() }),
  z.object({ type: z.literal("completed"), messageId: z.string() }),
]);
export type Update = z.infer<typeof event>;
export type Citation = z.infer<typeof citation>;
export type Source = Citation & { name: string };
export type Draft = z.infer<typeof draft>;
export type Artifact = Draft & { documentId: string; revision: number };
export type DocumentText = { id: string; name: string; pages: string[] };
export type Message = {
  id: string;
  role: "user" | "assistant";
  text: string;
  sources: Source[];
};
export type Thread = {
  summary: string;
  messages: Message[];
  artifact: Artifact | null;
  files: { name: string; messageId: string }[];
  status: string | null;
};

export const memorySettings = z
  .strictObject({
    enabled: z.boolean(),
    notes: z
      .string()
      .trim()
      .max(2000)
      .refine((value) => !value.includes("\0")),
  })
  .refine((value) => !value.enabled || value.notes.length > 0);
export type MemorySettings = z.infer<typeof memorySettings>;
