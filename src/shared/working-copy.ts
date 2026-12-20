import { z } from "zod";
import { univerBodyWithLimit } from "./univer";

export const maxCopyBytes = 12 * 1024 * 1024;
export const workingCopyBody = univerBodyWithLimit(1_000_000);
export const workingCopyWrite = z.strictObject({
  baseRevision: z.int32().nonnegative(),
  document: workingCopyBody,
});
export type WorkingCopyWrite = z.infer<typeof workingCopyWrite>;
