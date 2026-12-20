import { z } from "zod";
import type { AgentLimits } from "../profile/limits";
import { Problem, validatePages, type AttachmentError } from "./files";

const upload = z.object({ file_id: z.string().regex(/^reducto:\/\/\S+$/) });
const block = z.object({
  type: z.string(),
  content: z.string(),
  bbox: z.object({ page: z.int().positive() }),
});
const parsed = z.object({
  usage: z.object({ num_pages: z.int().positive() }),
  result: z.object({ chunks: z.array(z.object({ blocks: z.array(block) })) }),
});
type Settings = { key: string; signal: AbortSignal };
export type Post = (url: string, init: RequestInit) => Promise<Response>;
const incomplete = (code: AttachmentError, detail: string) =>
  new Problem(502, "Reconstrucción incompleta. " + detail, code);

const row = z.tuple([
  z.string().regex(/^p[1-9]\d*$/i),
  z.string().regex(/^[^«»\n]+$/),
  z.string(),
  z.string().regex(/^[^«»\n]+$/),
]);
const quantity = /^(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?$/;
// Reducto marks exponents as HTML; statements read m² and m³ like the printed page.
const powers = { "2": "²", "3": "³" } as const;
const readable = (unit: string) =>
  unit.replace(/<sup>([23])<\/sup>/g, (_, n: "2" | "3") => powers[n]);
function statements(cells: string[]) {
  const match = row.safeParse(cells);
  if (!match.success) return [];
  const [id, description, value, marked] = match.data;
  const unit = readable(marked);
  const label = "Partida " + id.toLowerCase();
  const text = [
    label + ": «" + description + "».",
    "Unidad de la " + label + ": «" + unit + "».",
  ];
  if (quantity.test(value))
    text.push("Cantidad de la " + label + ": " + value + " " + unit + ".");
  return text;
}

function table(content: string) {
  try {
    return readTable(content);
  } catch {
    throw incomplete("OCR_TABLE", "No se pudo interpretar una tabla del PDF.");
  }
}
function readTable(content: string) {
  const [header, ...rows] = z
    .array(z.array(z.string()))
    .min(1)
    .parse(JSON.parse(content));
  if (
    header.map((cell) => cell.trim().toLowerCase()).join("|") !==
    "partida|descripción|cantidad|unidad"
  )
    return content;
  // Preserve the original cells and expose labelled statements to the citation verifier.
  return [content + ".", ...rows.flatMap(statements)].join("\n");
}

function pagesOf(data: z.infer<typeof parsed>, count: number) {
  if (data.usage.num_pages !== count)
    throw incomplete(
      "OCR_PAGE_COUNT",
      "El número de páginas recibido no coincide con el PDF.",
    );
  const pages = Array.from({ length: count }, (): string[] => []);
  for (const entry of data.result.chunks.flatMap((chunk) => chunk.blocks)) {
    const page = pages[entry.bbox.page - 1];
    if (!page)
      throw incomplete(
        "OCR_PAGE_INDEX",
        "La lectura indica una página fuera del PDF.",
      );
    page.push(entry.type === "Table" ? table(entry.content) : entry.content);
  }
  return pages.map((lines, i) => {
    const text = lines.join("\n").trim();
    if (!text)
      throw new Problem(
        422,
        "Reconstrucción incompleta. Página " +
          (i + 1) +
          " ilegible. Pendiente de Abastecimiento. Adjunta una copia legible.",
        "OCR_PAGE_EMPTY",
      );
    return text;
  });
}

export function interrupted(signal: AbortSignal) {
  if (
    signal.reason instanceof DOMException &&
    signal.reason.name === "TimeoutError"
  )
    return incomplete("OCR_TIMEOUT", "Se agotó el tiempo de lectura.");
  return incomplete("OCR_CANCELLED", "Se canceló la lectura.");
}

type Stage = "UPLOAD" | "PARSE";
async function request<T>(
  post: Post,
  stage: Stage,
  body: FormData | string,
  { signal, key }: Settings,
  schema: z.ZodType<T>,
) {
  if (signal.aborted) throw interrupted(signal);
  const headers = new Headers({ Authorization: "Bearer " + key });
  if (!(body instanceof FormData))
    headers.set("Content-Type", "application/json");
  const response = await post(
    "https://platform.reducto.ai/" + stage.toLowerCase(),
    {
      method: "POST",
      headers,
      body,
      signal,
      redirect: "error",
    },
  ).catch(() => {
    if (signal.aborted) throw interrupted(signal);
    throw incomplete(
      `OCR_${stage}_NETWORK`,
      "No se pudo conectar con el servicio de lectura.",
    );
  });
  return readResponse(response, stage, schema, signal);
}
async function readResponse<T>(
  response: Response,
  stage: Stage,
  schema: z.ZodType<T>,
  signal: AbortSignal,
) {
  if (!response.ok)
    throw incomplete(
      `OCR_${stage}_HTTP_${response.status}`,
      "El servicio de lectura rechazó la solicitud.",
    );
  try {
    return schema.parse(await response.json());
  } catch {
    if (signal.aborted) throw interrupted(signal);
    throw incomplete(
      `OCR_${stage}_RESPONSE`,
      "El servicio de lectura devolvió una respuesta inválida.",
    );
  }
}

export async function parseScan(
  file: File,
  count: number,
  limits: AgentLimits,
  settings: Settings,
  post: Post = fetch,
) {
  const body = new FormData();
  body.set("file", file, "document.pdf");
  const { file_id } = await request(post, "UPLOAD", body, settings, upload);
  const result = await request(
    post,
    "PARSE",
    JSON.stringify({
      input: file_id,
      settings: { model: "r-1-mini" },
      formatting: { table_output_format: "json", merge_tables: false },
    }),
    settings,
    parsed,
  );
  const pages = pagesOf(result, count);
  try {
    validatePages(pages, limits);
  } catch (error) {
    if (error instanceof Problem)
      throw new Problem(error.status, error.message, "OCR_TEXT");
    throw error;
  }
  return pages;
}
