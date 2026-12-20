import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { santiagoDay } from "../offers/viability";
import type { Paid } from "../profile/schemas";

// OpenAI bills its web search tool at USD 10 per 1,000 calls, plus tokens.
const WEB_SEARCH_USD = 0.01;

export type Quote = {
  amount: number;
  url: string;
  retrievedOn: string;
  seal: string;
};
export type PriceSearch =
  | { status: "found"; quote: Quote }
  | { status: "not-found" }
  | { status: "failed" };

const reply = z.object({
  output: z.array(
    z.looseObject({
      type: z.string(),
      content: z
        .array(
          z.looseObject({
            text: z.string().optional(),
            annotations: z
              .array(
                z.looseObject({ type: z.string(), url: z.string().optional() }),
              )
              .optional(),
          }),
        )
        .optional(),
    }),
  ),
  usage: z.object({ input_tokens: z.number(), output_tokens: z.number() }),
});

const prompt = (query: string) =>
  "Buscá en la web un precio publicado en Chile, en pesos chilenos, para: " +
  query +
  ". Respondé una sola línea: PRECIO=<monto entero en CLP> y la cita de la página donde aparece ese precio. Si no encontrás un precio publicado, respondé PRECIO=NO.";

// The quote's amount, URL and day signed by the server, so a tool can tell a
// price the search returned from one the model wrote.
function sign(amount: number, url: string, retrievedOn: string) {
  return createHmac("sha256", process.env.BETTER_AUTH_SECRET!)
    .update(JSON.stringify([amount, url, retrievedOn]))
    .digest("base64url");
}

export function verifyQuote(quote: Quote) {
  const expected = Buffer.from(
    sign(quote.amount, quote.url, quote.retrievedOn),
  );
  const given = Buffer.from(quote.seal);

  return given.length === expected.length && timingSafeEqual(given, expected);
}

type Part = { text?: string; annotations?: { type: string; url?: string }[] };

// The one page the reply cites. With two pages, nothing tells which one
// holds the price.
function citedUrl(parts: Part[]) {
  const pages = new Set(
    parts
      .flatMap((part) => part.annotations ?? [])
      .flatMap((note) =>
        note.type === "url_citation" && note.url ? [note.url] : [],
      ),
  );

  return pages.size === 1 ? [...pages][0] : undefined;
}

// The whole amount of pesos on the "PRECIO=" line, with or without thousands
// dots, or null. A decimal amount is refused, not misread.
function priceIn(parts: Part[]) {
  const text = parts.map((part) => part.text ?? "").join("\n");
  const amount = Number(
    /PRECIO=\s*\$?\s*(\d{1,3}(?:\.\d{3})+|\d+)(?![.,]?\d)/
      .exec(text)?.[1]
      .replaceAll(".", ""),
  );

  return Number.isSafeInteger(amount) && amount > 0 ? amount : null;
}

function quoteOf(body: z.infer<typeof reply>): PriceSearch {
  const parts = body.output.flatMap((item) =>
    item.type === "message" ? (item.content ?? []) : [],
  );
  const url = citedUrl(parts);
  const amount = priceIn(parts);

  if (!url || amount === null) return { status: "not-found" };

  const retrievedOn = santiagoDay(new Date());

  return {
    status: "found",
    quote: { amount, url, retrievedOn, seal: sign(amount, url, retrievedOn) },
  };
}

const nothing = { input_tokens: 0, output_tokens: 0 };

// The Responses API's answer to one search, or null when it is unreachable or
// refuses. A cancelled turn still stops here.
async function ask(query: string, signal: AbortSignal) {
  try {
    const response = await fetch(
      (process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1") +
        "/responses",
      {
        method: "POST",
        signal,
        headers: {
          authorization: "Bearer " + process.env.OPENAI_API_KEY,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          model: process.env.OPENAI_MODEL,
          input: prompt(query),
          tools: [
            {
              type: "web_search",
              search_context_size: "low",
              user_location: { type: "approximate", country: "CL" },
            },
          ],
          max_tool_calls: 1,
        }),
      },
    );
    const body = reply.safeParse(await response.json());

    return response.ok && body.success ? body.data : null;
  } catch {
    signal.throwIfAborted();
    return null;
  }
}

// One web search for a published price in Chile, with what it cost.
export async function searchPrice(
  query: string,
  signal: AbortSignal,
): Promise<Paid<PriceSearch>> {
  const answer = await ask(query, signal);

  if (!answer)
    return { value: { status: "failed" }, usage: nothing, feeUsd: 0 };

  const calls = answer.output.filter((item) => item.type === "web_search_call");

  return {
    value: quoteOf(answer),
    usage: answer.usage,
    feeUsd: calls.length * WEB_SEARCH_USD,
  };
}
