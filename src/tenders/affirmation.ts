import { numbersIn } from "./stated";

// A sentence ends at punctuation, never at a thousands separator.
const sentenceEnd = /[!?;\n]|\.(?!\d)/gu;

// A contrast opens a clause with its own polarity: "Confirmo $X, pero no $Y".
const contrast = /(?<!\p{L})(?=(?:pero|sino|excepto|salvo|menos)(?!\p{L}))/giu;

// Doubt, a question or a condition leaves every amount of its sentence open.
const doubt =
  /[¿?]|(?<!\p{L})(?:creo|quiz[aá]s?|tal vez|a lo mejor|supongo|parece|probablemente|aunque|podr[ií]a|deber[ií]a|confirmar(?:l[oa]s?)?|confirma|confirmen?|confirmar[eé]|confirmaremos|confirmar[ií]a|confirmar[ií]amos|no (?:estoy|estamos) segur[oa]s?|no s[eé]|si(?! ?,))(?!\p{L})/iu;

// A negation, exclusion or rejection refuses the amounts of its clause.
const negation =
  /(?<!\p{L})(?:no|nunca|jam[aá]s|tampoco|ni|sin|ning[uú]n[oa]?|excepto|salvo|menos|rechaz[oa]|rechazamos|incorrect[oa]s?|err[oó]ne[oa]s?|falso)(?!\p{L})/iu;

type Clause = { start: number; end: number; refused: boolean };

function clausesOf(sentence: string, offset: number): Clause[] {
  const doubtful = doubt.test(sentence);
  const cuts = [
    0,
    ...Array.from(sentence.matchAll(contrast), (match) => match.index),
    sentence.length,
  ];

  return cuts.slice(1).map((end, at) => ({
    start: offset + cuts[at],
    end: offset + end,
    refused: doubtful || negation.test(sentence.slice(cuts[at], end)),
  }));
}

function clauses(message: string): Clause[] {
  const ends = [
    ...Array.from(
      message.matchAll(sentenceEnd),
      (match) => match.index + match[0].length,
    ),
    message.length,
  ];

  return ends.flatMap((end, at) => {
    const start = at === 0 ? 0 : ends[at - 1];

    return clausesOf(message.slice(start, end), start);
  });
}

/**
 * Whether the buyer's message affirms `value`: it states the amount, and no
 * statement of it is negated, excluded, questioned, doubted or conditioned.
 */
export function affirms(message: string, value: number) {
  const spans = clauses(message);
  const stated = numbersIn(message).filter(
    (reading) => reading.value === value,
  );

  return (
    stated.length > 0 &&
    stated.every(({ index }) =>
      spans.some(
        (span) => span.start <= index && index < span.end && !span.refused,
      ),
    )
  );
}
