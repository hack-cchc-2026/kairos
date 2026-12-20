import { expect, it, vi } from "vitest";
import { defineLimits } from "../src/profile/limits";
import { prepareFile, verifySources } from "../src/server/files";
import { parseScan } from "../src/server/reducto";
import { pdf } from "./pdf.mjs";

const limits = defineLimits();
const file = new File([pdf(["", ""])], "private.pdf");
const config = { key: "synthetic", signal: new AbortController().signal };
const block = (page: number, content: string, type = "Text") => ({
  type,
  content,
  bbox: { page },
});
const table = JSON.stringify([
  ["Partida", "Descripción", "Cantidad", "Unidad"],
  ["p1", "Tramo norte", "750,9", "m lineales"],
  ["p2", "Tramo sur", "", "m²"],
]);
function transport(blocks: ReturnType<typeof block>[]) {
  return vi.fn(async (url: string, init: RequestInit) => {
    expect(init.signal).toBe(config.signal);
    expect(init.redirect).toBe("error");
    expect(new Headers(init.headers).get("authorization")).toBe(
      "Bearer synthetic",
    );
    if (url === "https://platform.reducto.ai/upload") {
      expect(init.body).toBeInstanceOf(FormData);
      return Response.json({ file_id: "reducto://synthetic" });
    }
    expect(url).toBe("https://platform.reducto.ai/parse");
    expect(JSON.parse(String(init.body))).toMatchObject({
      input: "reducto://synthetic",
      settings: { model: "r-1-mini" },
      formatting: { table_output_format: "json", merge_tables: false },
    });
    return Response.json({
      usage: { num_pages: 2 },
      result: { chunks: [{ blocks }] },
    });
  });
}
it("preserves page numbers, headings, rows and missing cells without inventing quantities", async () => {
  const post = transport([
    block(2, "Tramos", "Title"),
    block(2, table, "Table"),
    block(1, "Portada"),
  ]);
  const pages = await parseScan(file, 2, limits, config, post);
  expect(pages[0]).toBe("Portada");
  expect(pages[1]).toContain("Tramos\n" + table);
  expect(pages[1]).toContain("Cantidad de la Partida p1: 750,9 m lineales.");
  expect(pages[1]).toContain("Partida p2: «Tramo sur».");
  expect(pages[1]).not.toContain("Cantidad de la Partida p2:");
  expect(post).toHaveBeenCalledTimes(2);
});
it("keeps text-only files local, validates before OCR and detects scans", async () => {
  expect(
    (await prepareFile(new File(["dato"], "doc.txt"), limits, true)).scan,
  ).toBe(false);
  expect(
    (await prepareFile(new File([pdf(["dato"])], "doc.pdf"), limits, true))
      .scan,
  ).toBe(false);
  expect((await prepareFile(file, limits, true)).scan).toBe(true);
  await expect(prepareFile(file, limits, false)).rejects.toMatchObject({
    status: 422,
  });
  await expect(
    prepareFile(file, defineLimits({ maxPdfPages: 1 }), true),
  ).rejects.toMatchObject({ status: 413 });
});
it("fails closed for missing, out-of-range, empty and oversize OCR pages", async () => {
  for (const blocks of [
    [block(1, "uno")],
    [block(1, "uno"), block(3, "tres")],
    [block(1, ""), block(2, "dos")],
  ]) {
    await expect(
      parseScan(file, 2, limits, config, transport(blocks)),
    ).rejects.toThrow(/incompleta/);
  }
  await expect(
    parseScan(
      file,
      2,
      defineLimits({ maxFileChars: 4 }),
      config,
      transport([block(1, "uno"), block(2, "dos")]),
    ),
  ).rejects.toMatchObject({ status: 413 });
});
it("does not retry failed uploads, leak content or send after cancellation", async () => {
  const post = vi.fn(async () => new Response("private", { status: 503 }));
  await expect(parseScan(file, 2, limits, config, post)).rejects.toThrow(
    /incompleta/,
  );
  await expect(
    parseScan(
      file,
      2,
      limits,
      { ...config, signal: AbortSignal.abort() },
      post,
    ),
  ).rejects.toThrow();
  expect(post).toHaveBeenCalledOnce();
});
it("states superscript units as m² and m³ so a literal quote of the statement verifies", async () => {
  const marked = JSON.stringify([
    ["Partida", "Descripción", "Cantidad", "Unidad"],
    ["p1", "Excavación", "40,5", "m<sup>3</sup>"],
    ["p2", "Tramo sur", "12.826,8", "m<sup>2</sup>"],
  ]);
  const pages = await parseScan(
    file,
    2,
    limits,
    config,
    transport([block(1, marked, "Table"), block(2, "Anexo")]),
  );
  // The OCR cells stay as received; only the labelled statements read as text.
  expect(pages[0]).toContain(marked);
  expect(pages[0]).toContain("Unidad de la Partida p2: «m²».");
  expect(pages[0]).toContain("Cantidad de la Partida p2: 12.826,8 m².");
  expect(pages[0]).toContain("Cantidad de la Partida p1: 40,5 m³.");
  const files = [{ id: "a", name: "scan.pdf", pages }];
  expect(
    verifySources(
      [
        {
          attachmentId: "a",
          page: 1,
          quote: "Cantidad de la Partida p2: 12.826,8 m².",
        },
      ],
      files,
    ),
  ).toHaveLength(1);
});

it.each(["UPLOAD", "PARSE"])(
  "identifies %s HTTP, network and invalid responses without private details",
  async (stage) => {
    for (const [reason, reply] of [
      [
        "HTTP_429",
        async () => new Response("private provider details", { status: 429 }),
      ],
      [
        "NETWORK",
        async () => {
          throw Error("private provider details");
        },
      ],
      ["RESPONSE", async () => new Response("private provider details")],
      [
        "RESPONSE",
        async () => Response.json({ secret: "private provider details" }),
      ],
    ] as const) {
      const result = parseScan(file, 2, limits, config, async (url) =>
        stage === "PARSE" && url.endsWith("/upload")
          ? Response.json({ file_id: "reducto://private" })
          : reply(),
      );
      await expect(result).rejects.toMatchObject({
        code: "OCR_" + stage + "_" + reason,
        message: expect.not.stringMatching(/private|synthetic/),
      });
    }
  },
);
it("distinguishes missing, misnumbered and malformed OCR content", async () => {
  for (const [code, blocks] of [
    ["OCR_PAGE_EMPTY", [block(1, "first")]],
    ["OCR_PAGE_INDEX", [block(3, "outside")]],
    ["OCR_TABLE", [block(1, "private broken data", "Table")]],
  ] as const) {
    await expect(
      parseScan(file, 2, limits, config, transport([...blocks])),
    ).rejects.toMatchObject({ code });
  }
  await expect(
    parseScan(file, 3, limits, config, transport([])),
  ).rejects.toMatchObject({ code: "OCR_PAGE_COUNT" });
  await expect(
    parseScan(
      file,
      2,
      limits,
      { ...config, signal: AbortSignal.abort() },
      transport([]),
    ),
  ).rejects.toMatchObject({ code: "OCR_CANCELLED" });
  await expect(
    parseScan(
      file,
      2,
      limits,
      {
        ...config,
        signal: AbortSignal.abort(new DOMException("private", "TimeoutError")),
      },
      transport([]),
    ),
  ).rejects.toMatchObject({ code: "OCR_TIMEOUT" });
});
