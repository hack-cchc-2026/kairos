export const escaped = (word: string) =>
  word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const token =
  /(?:(?<![\p{L}\p{N}])-\s?\$?\s?|\$\s?(?:-\s?)?)?[\p{L}\p{N}]+(?:[.,/-][\p{L}\p{N}]+)*/gu;

function cutsToken(page: string) {
  const spans = Array.from(page.matchAll(token), (match) => ({
    start: match.index,
    end: match.index + match[0].length,
  }));

  return (at: number) => spans.some(({ start, end }) => start < at && at < end);
}

export function quoteSpans(page: string, quote: string) {
  const words = quote.trim().split(/\s+/);

  if (words[0] === "") return [];

  const passage = new RegExp(words.map(escaped).join("\\s+"), "gu");
  const cuts = cutsToken(page);
  const spans: { start: number; end: number }[] = [];

  for (let match = passage.exec(page); match; match = passage.exec(page)) {
    const start = match.index;
    const end = start + match[0].length;

    if (!cuts(start) && !cuts(end)) spans.push({ start, end });

    passage.lastIndex = start + 1;
  }

  return spans;
}

export const findQuote = (page: string, quote: string) =>
  quoteSpans(page, quote)[0] ?? null;
