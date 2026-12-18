import { extractText, getDocumentProxy } from "unpdf";
import type { Citation, DocumentText, Source } from "../shared/contracts";
export class Problem extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
async function pdf(bytes: Uint8Array) {
  const doc = await getDocumentProxy(bytes);
  try {
    if (doc.numPages > 50)
      throw new Problem(413, "El PDF supera las 50 páginas.");
    return (await extractText(doc, { mergePages: false })).text;
  } finally {
    await doc.cleanup();
  }
}
async function decode(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (/\.txt$/i.test(file.name))
    return [new TextDecoder("utf8", { fatal: true }).decode(bytes)];
  if (
    !/\.pdf$/i.test(file.name) ||
    new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-"
  )
    throw new Problem(422, "Usá PDF o TXT.");
  return pdf(bytes);
}
export async function extractPages(file: File) {
  if (file.size > 5 * 1024 * 1024)
    throw new Problem(413, "Máximo 5 MiB por archivo.");
  const pages = await decode(file).catch(() => {
    throw new Problem(
      422,
      "No se pudo leer el archivo. Usá PDF con texto o TXT UTF-8.",
    );
  });
  const all = pages.join("").trim();
  if (!all || all.includes("\0"))
    throw new Problem(422, "El archivo no contiene texto legible.");
  if (all.length > 250000)
    throw new Problem(413, "El archivo supera los 250.000 caracteres.");
  return pages;
}
function normalize(value: string) {
  return value.replace(/\s+/g, " ").trim();
}
export function verifySources(
  refs: Citation[],
  files: DocumentText[],
): Source[] {
  return refs.flatMap((ref) => {
    const file = files.find((f) => f.id === ref.attachmentId);
    const page = file?.pages[ref.page - 1];
    if (!file || !page) return [];
    return normalize(page).includes(normalize(ref.quote))
      ? [{ ...ref, name: file.name }]
      : [];
  });
}
