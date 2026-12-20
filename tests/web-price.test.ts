import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { searchPrice, verifyQuote } from "../src/server/web-price";

const url = "https://proveedor.example/saco-de-basura";
const reply = (text: string, cited: string[], searches = 1) => ({
  output: [
    { type: "reasoning", content: [] },
    ...Array.from({ length: searches }, (_, i) => ({
      type: "web_search_call",
      id: "ws_" + i,
      status: "completed",
    })),
    { type: "reasoning", content: [] },
    {
      type: "message",
      role: "assistant",
      content: [
        {
          type: "output_text",
          text,
          annotations: cited.map((page) => ({
            type: "url_citation",
            url: page,
            title: "Saco",
            start_index: 0,
            end_index: 5,
          })),
        },
      ],
    },
  ],
  usage: { input_tokens: 1200, output_tokens: 30 },
});

let sent: { url: string; body: Record<string, unknown> }[] = [];
const answer = (status: number, body: unknown) =>
  vi.stubGlobal(
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      sent.push({ url: request.url, body: await request.json() });
      return Response.json(body, { status });
    },
  );

beforeEach(() => {
  sent = [];
  vi.stubEnv("OPENAI_BASE_URL", "http://127.0.0.1:1/v1");
  vi.stubEnv("OPENAI_API_KEY", "test-only");
  vi.stubEnv("OPENAI_MODEL", "gpt-test");
  vi.stubEnv("BETTER_AUTH_SECRET", "test-secret");
  vi.useFakeTimers({ now: new Date("2026-12-19T02:00:00Z"), toFake: ["Date"] });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("a web price search", () => {
  it("asks for one search in Chile and returns a sealed quote with its first cited URL", async () => {
    answer(200, reply("PRECIO=1.890", [url]));

    const search = await searchPrice(
      "Saco de basura 120 L",
      AbortSignal.timeout(1000),
    );

    expect(sent[0].url).toBe("http://127.0.0.1:1/v1/responses");
    expect(sent[0].body).toMatchObject({
      model: "gpt-test",
      tools: [
        {
          type: "web_search",
          search_context_size: "low",
          user_location: { type: "approximate", country: "CL" },
        },
      ],
      max_tool_calls: 1,
    });
    expect(search.usage).toEqual({ input_tokens: 1200, output_tokens: 30 });
    expect(search.feeUsd).toBe(0.01);
    expect(search.value).toMatchObject({
      status: "found",
      quote: { amount: 1890, url, retrievedOn: "2026-12-18" },
    });
  });

  it("pays for every search the model ran, even past the one it was allowed", async () => {
    answer(200, reply("PRECIO=3900 (importadora.cl)", [url], 2));

    const search = await searchPrice("Guantes", AbortSignal.timeout(1000));

    expect(search.feeUsd).toBe(0.02);
    expect(search.value).toMatchObject({ status: "found" });
  });

  it("reads a price written with the peso sign and followed by its source", async () => {
    answer(200, reply("PRECIO=$ 1.890 (sodimac.cl)", [url, url]));

    const search = await searchPrice("Saco", AbortSignal.timeout(1000));

    expect(search.value).toMatchObject({
      status: "found",
      quote: { amount: 1890, url },
    });
  });

  it("keeps no price that is not a whole amount of pesos, or that two pages could back", async () => {
    answer(200, reply("PRECIO=1890.50", [url]));
    const decimal = await searchPrice("Saco", AbortSignal.timeout(1000));
    answer(200, reply("PRECIO=1890", [url, "https://otra.example/saco", url]));
    const ambiguous = await searchPrice("Saco", AbortSignal.timeout(1000));

    expect(decimal.value).toEqual({ status: "not-found" });
    expect(ambiguous.value).toEqual({ status: "not-found" });
  });

  it("finds nothing without a price or without a cited page, and still pays the search", async () => {
    answer(200, reply("PRECIO=NO", [url]));
    const none = await searchPrice("Insumo raro", AbortSignal.timeout(1000));
    answer(200, reply("PRECIO=1890", []));
    const uncited = await searchPrice("Insumo raro", AbortSignal.timeout(1000));

    expect(none.value).toEqual({ status: "not-found" });
    expect(uncited.value).toEqual({ status: "not-found" });
    expect(none.feeUsd).toBe(0.01);
  });

  it("reports a failed request without a fee", async () => {
    answer(500, { error: { message: "down" } });

    const failed = await searchPrice("Saco", AbortSignal.timeout(1000));

    expect(failed).toEqual({
      value: { status: "failed" },
      usage: { input_tokens: 0, output_tokens: 0 },
      feeUsd: 0,
    });
  });

  it("reports an unreachable endpoint as failed, and still stops when the turn is cancelled", async () => {
    vi.stubGlobal("fetch", async (_: RequestInfo | URL, init?: RequestInit) => {
      init?.signal?.throwIfAborted();
      throw new TypeError("fetch failed");
    });

    await expect(
      searchPrice("Saco", AbortSignal.timeout(1000)),
    ).resolves.toEqual({
      value: { status: "failed" },
      usage: { input_tokens: 0, output_tokens: 0 },
      feeUsd: 0,
    });
    await expect(
      searchPrice("Saco", AbortSignal.abort()),
    ).rejects.toMatchObject({ name: "AbortError" });
  });
});

describe("a quote's seal", () => {
  it("holds only for the amount, URL and day the search returned", async () => {
    answer(200, reply("PRECIO=1890", [url]));
    const { value } = await searchPrice("Saco", AbortSignal.timeout(1000));
    if (value.status !== "found") throw new Error("Expected a quote.");

    expect(verifyQuote(value.quote)).toBe(true);
    expect(verifyQuote({ ...value.quote, amount: 1000 })).toBe(false);
    expect(verifyQuote({ ...value.quote, url: "https://otro.example" })).toBe(
      false,
    );
    expect(verifyQuote({ ...value.quote, seal: "x" })).toBe(false);
  });
});
