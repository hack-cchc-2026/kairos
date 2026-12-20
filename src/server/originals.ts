import { createHash } from "node:crypto";
import { z } from "zod";
import { isPdf, Problem } from "./files";
import { originalRecord } from "./store";
import { objectStorage } from "./object-storage";

export const originalKey = (conversationId: string, digest: string) =>
  "private/conversations/" + conversationId + "/originals/" + digest;

export const fingerprint = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");

async function readOriginal(
  conversationId: string,
  id: string,
  signal: AbortSignal,
) {
  const { name, digest } = await originalRecord(
    conversationId,
    z.uuid().parse(id),
  );
  const storage = objectStorage();
  if (!storage)
    throw new Problem(
      503,
      "Almacenamiento de originales desactivado.",
      "ORIGINAL_CONFIG",
    );
  const bytes = await storage.get(originalKey(conversationId, digest), signal);
  if (fingerprint(bytes) !== digest)
    throw new Problem(
      503,
      "No se pudo verificar el archivo original.",
      "ORIGINAL_INTEGRITY",
    );
  return new File([new Uint8Array(bytes)], name);
}

const filename = (name: string) =>
  "filename*=UTF-8''" + encodeURIComponent(name).replaceAll("'", "%27");

export async function downloadOriginal(
  conversationId: string,
  id: string,
  signal: AbortSignal,
) {
  const file = await readOriginal(conversationId, id, signal);
  return new Response(file, {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": "attachment; " + filename(file.name),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function viewOriginal(
  conversationId: string,
  id: string,
  signal: AbortSignal,
) {
  const file = await readOriginal(conversationId, id, signal);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!isPdf(file.name, bytes))
    throw new Problem(415, "Solo un PDF se puede abrir en línea.");
  return new Response(bytes, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": "inline; " + filename(file.name),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "frame-ancestors 'self'",
    },
  });
}

export async function turnFiles(
  data: FormData,
  conversationId: string,
  maxFiles: number,
  signal: AbortSignal,
) {
  const uploads = z.array(z.file()).max(maxFiles).parse(data.getAll("files"));
  const originalId = data.get("originalId");
  if (!originalId) return { uploads, reused: false };
  if (uploads.length)
    throw new Problem(
      400,
      "Elige entre adjuntar archivos o volver a procesar un original.",
    );
  const original = await readOriginal(
    conversationId,
    z.uuid().parse(originalId),
    signal,
  );
  return { uploads: [original], reused: true };
}
