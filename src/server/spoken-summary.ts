const maxChars = 280;

const pointer = "Te dejé el detalle en el chat.";

const budget = maxChars - pointer.length - 1;

const fenced = /```[\s\S]*?(?:```|$)/g;

const unspoken = /^\s*(?:\||#{1,6}\s|(?:[-*_]\s*){3,}$)/;

const markup: [RegExp, string][] = [
  [/^\s*(?:[-*+•]|\d+[.)])\s+/, ""],
  [/^\s*>\s?/, ""],
  [/!\[[^\]]*\]\([^)]*\)/g, ""],
  [/\[([^\]]+)\]\([^)]*\)/g, "$1"],
  [/<?(?:https?:\/\/|www\.)[^\s<>]*[^\s<>.,;:!?)"'»”]>?/g, "el enlace"],
  [/[*`~]|__/g, ""],
  [/\s+/g, " "],
];

const boundary = /(?<=[.!?…]["'»”)]?)\s+(?=[¿¡"'«“(]?\p{Lu})/u;

const ended = /[.!?…:;]["'»”)]?$/u;

const cues = [
  /(?<!\p{L})(?:recom(?:iend|end)|sug(?:ier|er)|propong|aconsej|(?:siguiente|pr[oó]ximo) paso)/iu,
  /(?<!\p{L})(?:debes|deber[ií]as|debemos|conviene|convendr[ií]a|hay que|tienes que|necesitas|te toca)(?!\p{L})/iu,
  /[¿?]|(?<!\p{L})decid(?:e|es|as|ir|amos)(?!\p{L})/iu,
];

const filler =
  /^[¡¿]?(?:hola|buen[oa]s|claro|perfecto|por supuesto|gracias|listo|entendido|de acuerdo|genial)(?!\p{L})[^.!?]{0,30}[.!?]?$/iu;

function close(sentence: string) {
  return ended.test(sentence) ? sentence : `${sentence}.`;
}

function phrases(line: string) {
  const spoken = unspoken.test(line)
    ? ""
    : markup
        .reduce((text, [pattern, words]) => text.replace(pattern, words), line)
        .trim();

  return spoken ? spoken.split(boundary).map(close) : [];
}

function fits(sentence: string) {
  return sentence.length <= budget;
}

function advice(sentences: string[]) {
  const fitting = sentences.filter(fits);

  for (const cue of cues) {
    const match = fitting.findLast((sentence) => cue.test(sentence));
    if (match) return match;
  }

  const opening = sentences.find((sentence) => !filler.test(sentence));

  return opening && fits(opening) ? opening : undefined;
}

export function spokenSummary(
  text: string,
  format: "audio" | "summary" = "audio",
): string {
  const sentences = text.replace(fenced, "\n").split("\n").flatMap(phrases);
  const whole = sentences.join(" ");

  if (whole && whole.length <= maxChars) return whole;

  const chosen = advice(sentences);
  if (format === "summary")
    return (
      chosen ?? "Sin extracto breve disponible. Resultado completo en el chat."
    );

  return chosen ? `${chosen} ${pointer}` : pointer;
}
