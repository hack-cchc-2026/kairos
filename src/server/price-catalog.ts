import { z } from "zod";
import { webReference } from "../tenders/schema";
import type { Lookup } from "../tenders/reference-prices";

const listing = webReference
  .omit({ source: true })
  .extend({ url: z.httpUrl() });

async function catalog(signal: AbortSignal) {
  const endpoint = z
    .url({ protocol: /^https$/ })
    .safeParse(process.env.KAI_PRICE_CATALOG_URL);
  if (!endpoint.success) return [];
  try {
    const response = await fetch(endpoint.data, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
      redirect: "error",
      cache: "no-store",
    });
    if (!response.ok) return [];
    const data = z
      .array(listing)
      .max(1000)
      .parse(await response.json());
    const date = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "America/Santiago",
    }).format(new Date());
    return data.map(({ url, ...quote }) => ({
      ...quote,
      source: { kind: "web" as const, url, date },
    }));
  } catch {
    signal.throwIfAborted();
    return [];
  }
}

// Download once per estimate. Matching stays local, even for public prices.
export function catalogLookup(signal: AbortSignal): Lookup {
  let loaded: ReturnType<typeof catalog> | undefined;
  return async (family) => {
    loaded ??= catalog(signal);
    return (await loaded).filter((q) => q.family === family);
  };
}
