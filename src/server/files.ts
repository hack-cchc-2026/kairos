import type { AgentLimits } from "../profile/limits";
import { extractText, getDocumentProxy, getResolvedPDFJS } from "unpdf";
import {
  isPdfName,
  type Citation,
  type DocumentText,
  type Message,
  type Source,
} from "../shared/contracts";
import { findQuote } from "../shared/quote";
export type AttachmentError =
  | `OCR_${"UPLOAD" | "PARSE"}_${"NETWORK" | "RESPONSE" | `HTTP_${number}`}`
  | "OCR_CONFIG"
  | "OCR_BUDGET"
  | "OCR_PAGE_COUNT"
  | "OCR_PAGE_INDEX"
  | "OCR_PAGE_EMPTY"
  | "OCR_TABLE"
  | "OCR_TIMEOUT"
  | "OCR_CANCELLED"
  | "OCR_TEXT"
  | "OCR_SAVE"
  | "ORIGINAL_CONFIG"
  | "ORIGINAL_READ"
  | "ORIGINAL_WRITE"
  | "ORIGINAL_INTEGRITY"
  | "ORIGINAL_SAVE";

export class Problem extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: AttachmentError,
  ) {
    super(code ? "[" + code + "] " + message : message);
  }
}
// Agent middleware wraps errors, so a Problem can arrive as a cause.
export function problemIn(error: unknown): Problem | undefined {
  for (let e = error; e instanceof Error; e = e.cause)
    if (e instanceof Problem) return e;
}
async function hasImages(doc: Awaited<ReturnType<typeof getDocumentProxy>>) {
  const { OPS } = await getResolvedPDFJS();
  const paint = new Set<number>([
    OPS.paintImageXObject,
    OPS.paintInlineImageXObject,
    OPS.paintImageXObjectRepeat,
    OPS.paintImageMaskXObject,
  ]);
  for (let index = 1; index <= doc.numPages; index++) {
    const page = await doc.getPage(index);
    const operators = await page.getOperatorList();
    if (operators.fnArray.some((op) => paint.has(op))) return true;
  }
  return false;
}
async function pdf(bytes: Uint8Array, maxPages: number, inspect: boolean) {
  const doc = await getDocumentProxy(bytes);
  try {
    if (doc.numPages > maxPages)
      throw new Problem(413, "Máximo de páginas por PDF: " + maxPages + ".");
    const pages = (await extractText(doc, { mergePages: false })).text;
    const scan =
      inspect && (pages.some((page) => !page.trim()) || (await hasImages(doc)));
    return { pages, scan };
  } finally {
    await doc.cleanup();
  }
}
export const isPdf = (name: string, bytes: Uint8Array) =>
  isPdfName(name) && new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-";
async function decode(file: File, maxPages: number, inspect: boolean) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (/\.txt$/i.test(file.name))
    return {
      pages: [new TextDecoder("utf8", { fatal: true }).decode(bytes)],
      scan: false,
    };
  if (!isPdf(file.name, bytes)) throw new Problem(422, "Usa PDF o TXT.");
  return pdf(bytes, maxPages, inspect);
}
export async function extractPages(file: File, limits: AgentLimits) {
  return (await prepareFile(file, limits, false)).pages;
}
export async function prepareFile(
  file: File,
  limits: AgentLimits,
  inspect: boolean,
) {
  if (file.size > limits.maxFileMiB * 1024 * 1024)
    throw new Problem(413, "Máximo " + limits.maxFileMiB + " MiB por archivo.");
  const result = await decode(file, limits.maxPdfPages, inspect).catch(
    (error: unknown) => {
      if (error instanceof Problem) throw error;
      throw new Problem(
        422,
        "No se pudo leer el archivo. Usa PDF con texto o TXT UTF-8.",
      );
    },
  );
  validatePages(result.pages, limits, result.scan);
  return result;
}
export function validatePages(
  pages: string[],
  limits: AgentLimits,
  allowBlank = false,
) {
  const all = pages.join("");
  if ((!allowBlank && !all.trim()) || all.includes("\0"))
    throw new Problem(422, "El archivo no contiene texto legible.");
  if (all.length > limits.maxFileChars)
    throw new Problem(
      413,
      "El archivo supera los " +
        limits.maxFileChars.toLocaleString("es-CL") +
        " caracteres.",
    );
}
export function verifySources(
  refs: Citation[],
  files: DocumentText[],
): Source[] {
  return refs.flatMap((ref) => {
    const file = files.find((f) => f.id === ref.attachmentId);
    const page = file?.pages[ref.page - 1];
    if (!file || !page) return [];
    return findQuote(page, ref.quote) ? [{ ...ref, name: file.name }] : [];
  });
}

const citationLimit = 8;

export function recentCitations(
  replies: Pick<Message, "role" | "sources">[],
  files: DocumentText[],
) {
  const latest = replies.find(
    (reply) => reply.role === "assistant" && reply.sources.length > 0,
  );
  const refs = latest?.sources.slice(0, citationLimit) ?? [];
  return verifySources(refs, files).map(({ attachmentId, page, quote }) => ({
    attachmentId,
    page,
    quote,
  }));
}
