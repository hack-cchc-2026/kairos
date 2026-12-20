import { z } from "zod";
import {
  cite,
  clausesOf,
  clp,
  draftPassages,
  excerpt,
  given,
  inChile,
  numberedAnnexes,
  quoteOf,
  sentences,
  shownChileDay,
  shownDay,
  type Citation,
  type Draft,
  type Warning,
  type Passage,
  type Tender,
} from "./passages";
import { compareInstants } from "./instants";
import { day, instant, money, tenderParts } from "./schema";

type Schedule = NonNullable<Tender["schedule"]>;
type Annex = NonNullable<Tender["annexes"]>[number];

const monthNames = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

const milestones = {
  publication: {
    name: "la publicación",
    subject:
      "publicaci[oó]n\\s+de\\s+(?:la\\s+licitaci[oó]n|las\\s+bases|los\\s+antecedentes)",
    mention:
      /\bpublicaci[oó]n\s+de\s+(?:la\s+licitaci[oó]n|las\s+bases|los\s+antecedentes)\b/i,
  },
  questionsStart: {
    name: "el inicio de las preguntas",
    subject: "inicio\\s+de\\s+(?:las\\s+)?(?:preguntas|consultas)",
    mention: /\binicio\s+de\s+(?:las\s+)?(?:preguntas|consultas)\b/i,
  },
  questionsEnd: {
    name: "el cierre de las preguntas",
    subject:
      "(?:cierre|t[eé]rmino|fin)\\s+de\\s+(?:las\\s+)?(?:preguntas|consultas)",
    mention:
      /\b(?:cierre|t[eé]rmino|fin)\s+de\s+(?:las\s+)?(?:preguntas|consultas)\b/i,
  },
  answersPublication: {
    name: "la publicación de las respuestas",
    subject: "publicaci[oó]n\\s+de\\s+(?:las\\s+)?respuestas",
    mention: /\brespuestas\b/i,
  },
  siteVisit: {
    name: "la visita a terreno",
    subject: "visita\\s+(?:a\\s+)?terreno",
    mention: /\bvisita\s+(?:a\s+)?terreno\b/i,
  },
  closing: {
    name: "el cierre de ofertas",
    subject:
      "cierre\\s+de\\s+(?:la\\s+)?(?:recepci[oó]n\\s+de\\s+)?(?:las\\s+)?ofertas",
    mention:
      /\bcierre\s+de\s+(?:la\s+)?(?:recepci[oó]n\s+de\s+)?(?:las\s+)?ofertas\b|\b(?:recepci[oó]n|presentaci[oó]n)\s+de\s+(?:las\s+)?ofertas\b/i,
  },
  opening: {
    name: "la apertura",
    subject: "apertura(?:\\s+de\\s+(?:las\\s+)?ofertas)?",
    mention: /\bapertura\b/i,
  },
  award: {
    name: "la adjudicación",
    subject: "adjudicaci[oó]n",
    mention: /\badjudicaci[oó]n\b/i,
  },
} satisfies Record<
  keyof Schedule,
  { name: string; subject: string; mention: RegExp }
>;

const milestoneKeys = tenderParts.schedule.keyof().options;

const milestoneOrder = [
  ["publication", "questionsStart"],
  ["questionsStart", "questionsEnd"],
  ["questionsEnd", "answersPublication"],
  ["answersPublication", "closing"],
  ["closing", "opening"],
  ["opening", "award"],
  ["publication", "siteVisit"],
  ["siteVisit", "closing"],
] as const satisfies readonly (readonly [keyof Schedule, keyof Schedule])[];

const deliberate =
  /\b(?:licitaci[oó]n(?:es)?|procesos?|contratos?|convocatorias?)\s+(?:anterior(?:es)?|previ[ao]s?|precedentes?)\b|\b(?:anterior(?:es)?|previ[ao]s?|precedentes?)\s+(?:licitaci[oó]n(?:es)?|procesos?|contratos?|convocatorias?)\b/i;
const continued =
  /\bpor\s+continuidad\b|\bse\s+mantienen?\b|\b(?:al\s+)?igual\s+que\b/i;
const contractTerm =
  /\b(?:contrato|servicio)\s+(?:dura|durar[aá]|(?:tiene|tendr[aá])\s+una\s+(?:duraci[oó]n|vigencia)\s+de)\s+(\d+)\s*meses\b|\b(?:duraci[oó]n|vigencia|plazo)\s+del\s+(?:contrato|servicio)\s+(?:es|ser[aá])\s+de\s+(\d+)\s*meses\b/i;
const budgetStated =
  /\bpresupuesto(\s+disponible)?(?:\s+total)?\s+(?:es|ser[aá]|asciende\s+a|alcanza)\s+(?:de\s+|a\s+)?(?:un\s+total\s+de\s+)?\$\s*(\d{1,3}(?:\.\d{3})+|\d+)/gi;

const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const capitalized = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

function datePattern(value: string) {
  const [year, month, date] = value.split("-");
  const dd = `0?${Number(date)}`;
  const mm = `0?${Number(month)}`;
  const forms = [
    `${year}-${month}-${date}`,
    `${dd}[-/.]${mm}[-/.]${year}`,
    `${dd}\\s+de\\s+${monthNames[Number(month) - 1]}(?:\\s+del?)?\\s+${year}`,
  ];

  return new RegExp(`(?<!\\d)(?:${forms.join("|")})(?!\\d)`, "gi");
}

function amountPattern(value: number) {
  const digits = `(?:${literal(clp.format(value))}|${value})(?![\\d]|[.,]\\d)`;

  return new RegExp(
    `(?:\\$|\\bCLP)\\s*${digits}|(?<![\\d.,$])${digits}\\s*(?:CLP|pesos)\\b`,
    "gi",
  );
}

const codePattern = (code: string) =>
  new RegExp(`(?<![\\w-])${literal(code)}(?![\\w-])`, "gi");

type Reference = {
  citation: Citation;
  label: string;
  shown: string;
  pattern: RegExp;
  role: "procurement" | "finance";
};

function previousReferences(tender: Tender): Reference[] {
  const previous = tender.previousTender;

  if (!previous) return [];

  const confirmed = given(money, tender.budget?.available);
  const reference = (
    field: string,
    label: string,
    quote: string,
    shown: string,
    pattern: RegExp,
    role: Reference["role"] = "procurement",
  ) => ({
    citation: { path: `previousTender.${field}`, quote },
    label,
    shown,
    pattern,
    role,
  });
  const date = (
    field: "publishedOn" | "closedOn" | "awardedOn",
    label: string,
  ) => {
    const value = given(day, previous[field]);

    return value === undefined
      ? []
      : [reference(field, label, value, shownDay(value), datePattern(value))];
  };
  const amount = (
    field: "estimatedAmount" | "awardedAmount" | "unitAmounts",
    label: string,
  ) => {
    const value = given(money, previous[field]);

    return value === undefined || value === confirmed
      ? []
      : [
          reference(
            field,
            label,
            String(value),
            `$${clp.format(value)}`,
            amountPattern(value),
            "finance",
          ),
        ];
  };

  return [
    reference(
      "code",
      "el ID",
      previous.code,
      previous.code,
      codePattern(previous.code),
    ),
    ...date("publishedOn", "la fecha de publicación"),
    ...date("closedOn", "la fecha de cierre"),
    ...date("awardedOn", "la fecha de adjudicación"),
    ...amount("estimatedAmount", "el monto estimado"),
    ...amount("awardedAmount", "el monto adjudicado"),
    ...amount("unitAmounts", "los montos unitarios"),
  ];
}

export function leftovers(tender: Tender): Warning[] {
  const references = previousReferences(tender);

  return draftPassages(tender).flatMap((passage) =>
    references.flatMap((reference): Warning[] => {
      const match = [...passage.text.matchAll(reference.pattern)].find(
        (found) => {
          const sentence = excerpt(passage.text, found);

          return !deliberate.test(sentence) || continued.test(sentence);
        },
      );

      return match
        ? [
            {
              severity: "warning",
              role: reference.role,
              description: `Quedó ${reference.label} de la licitación anterior (${reference.shown}) sin actualizar, o el texto no dice que es de la licitación anterior.`,
              citations: [quoteOf(passage, match), reference.citation],
            },
          ]
        : [];
    }),
  );
}

export function scheduleOrder(tender: Tender): Draft[] {
  return milestoneOrder.flatMap(([earlier, later]): Draft[] => {
    const from = given(instant, tender.schedule?.[earlier]);
    const to = given(instant, tender.schedule?.[later]);

    if (from === undefined || to === undefined) return [];

    if (compareInstants(to, from) >= 0) return [];

    return [
      {
        severity: "blocking",
        description: `${capitalized(milestones[later].name)} (${shownChileDay(to)}) queda antes de ${milestones[earlier].name} (${shownChileDay(from)}).`,
        citations: [
          { path: `schedule.${earlier}`, quote: from },
          { path: `schedule.${later}`, quote: to },
        ],
      },
    ];
  });
}

export function contractDuration(tender: Tender): Warning[] {
  const months = given(z.number(), tender.general?.contract.durationMonths);

  if (months === undefined) return [];

  return clausesOf(tender).flatMap(({ passage }): Warning[] => {
    const term = sentences(passage)
      .flatMap((sentence) => {
        const match = contractTerm.exec(sentence.text);
        const stated = match?.[1] ?? match?.[2];

        return stated === undefined || Number(stated) === months
          ? []
          : [{ sentence, stated }];
      })
      .at(0);

    return term
      ? [
          {
            severity: "warning",
            role: "procurement",
            description: `Las Bases dicen que el contrato dura ${term.stated} meses y la Ficha dice ${months}. Abastecimiento debe confirmar cuál rige.`,
            citations: [
              {
                path: "general.contract.durationMonths",
                quote: String(months),
              },
              cite(term.sentence),
            ],
          },
        ]
      : [];
  });
}

export function budgetAmount(tender: Tender): Warning[] {
  const available = given(money, tender.budget?.available);

  if (available === undefined) return [];

  const published = `$${clp.format(available)}`;
  const ficha = { path: "budget.available", quote: String(available) };

  return clausesOf(tender).flatMap(({ passage }) =>
    sentences(passage).flatMap((sentence) =>
      [...sentence.text.matchAll(budgetStated)].flatMap(
        ([, called, digits]): Warning[] =>
          Number(digits.replaceAll(".", "")) === available
            ? []
            : [
                {
                  severity: "warning",
                  role: "finance",
                  description:
                    called === undefined
                      ? `Las Bases dan un presupuesto de $${digits} sin decir si es el disponible, y la Ficha publica ${published}. Finanzas debe confirmar cuál rige.`
                      : `Las Bases dan un presupuesto disponible de $${digits} y la Ficha publica ${published}. Finanzas debe confirmar cuál rige.`,
                  citations: [ficha, cite(sentence)],
                },
              ],
      ),
    ),
  );
}

type StatedDay = {
  year?: string;
  month: number;
  date: number;
  shown: string;
  start: number;
  end: number;
};

const statedDays = [
  {
    pattern: /\b(\d{4})-(\d{2})-(\d{2})\b/g,
    read: (match: RegExpMatchArray) => ({
      year: match[1],
      month: Number(match[2]),
      date: Number(match[3]),
    }),
  },
  {
    pattern: /\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})\b/g,
    read: (match: RegExpMatchArray) => ({
      year: match[3],
      month: Number(match[2]),
      date: Number(match[1]),
    }),
  },
  {
    pattern: new RegExp(
      `\\b(\\d{1,2})\\s+de\\s+(${monthNames.join("|")})(?:\\s+del?\\s+(\\d{4}))?`,
      "gi",
    ),
    read: (match: RegExpMatchArray) => ({
      year: match[3],
      month: monthNames.indexOf(match[2].toLowerCase()) + 1,
      date: Number(match[1]),
    }),
  },
];

const daysIn = (text: string): StatedDay[] =>
  statedDays.flatMap(({ pattern, read }) =>
    [...text.matchAll(pattern)].map((match) => ({
      ...read(match),
      shown: match[0],
      start: match.index,
      end: match.index + match[0].length,
    })),
  );

const sameDay = (stated: StatedDay, scheduled: string) => {
  const [year, month, date] = inChile(scheduled).day.split("-");

  return (
    stated.month === Number(month) &&
    stated.date === Number(date) &&
    (stated.year === undefined || stated.year === year)
  );
};

const clockTime =
  /^,?\s+(?:a\s+las\s+(\d{1,2})(?:[:.](\d{2}))?(\s*(?:horas|hrs|h)\b)?|al?\s+mediod[ií]a)/i;
const twelveHour =
  /^\s*(?:de\s+la\s+(?:mañana|tarde|noche|madrugada)|[ap]\.?\s?m\.?(?!\p{L}))/iu;
const zoneNamed =
  /^\s*\(?\s*(?:[Hh]ora(?:rio)?s?\s+(?:oficial\s+)?)?(?:del?\s+)?([A-ZÁÉÍÓÚÑ]\p{L}*|chilena|continental|local)/u;
const chileZone = /^(?:Chile|Santiago|chilena|continental|local)$/;

function clockAfter(text: string): { time?: string; zone?: string } {
  const match = clockTime.exec(text);

  if (!match) return {};

  const [, hour, minutes, unit] = match;
  const rest = text.slice(match[0].length);

  if (
    hour !== undefined &&
    (Number(hour) > 23 ||
      twelveHour.test(rest) ||
      (minutes === undefined && unit === undefined && Number(hour) < 13))
  )
    return {};

  const time =
    hour === undefined
      ? "12:00"
      : `${hour.padStart(2, "0")}:${minutes ?? "00"}`;
  const zone = zoneNamed.exec(rest)?.[1];

  return zone === undefined || chileZone.test(zone) ? { time } : { time, zone };
}

const shownInstant = (scheduled: string) => {
  const { day, time } = inChile(scheduled);

  return `${shownDay(day)} a las ${time}`;
};

const asserting = (subject: string) =>
  new RegExp(
    `(?:^|[,;:]\\s+)(?:(?:el|la|los|las)\\s+)?(?:(?:fecha|d[ií]a|plazo)(?:\\s+y\\s+(?:la\\s+)?hora)?\\s+del?\\s+(?:(?:el|la|los|las)\\s+)?)?(?:${subject})\\s+(?:es|ser[aá]|se\\s+(?:realiza|realizar[aá]|efect[uú]a|efectuar[aá]))\\s+(?:el\\s+)?(?:d[ií]a\\s+)?`,
    "gi",
  );

const assertions = milestoneKeys.map((key) => ({
  key,
  pattern: asserting(milestones[key].subject),
}));

const clauseBreak = /[,;:]/g;

function boundToPrevious(text: string, day: StatedDay) {
  const before = text.slice(0, day.start);
  const opened = Math.max(
    0,
    ...[...before.matchAll(clauseBreak)].map((mark) => mark.index + 1),
  );

  return deliberate.test(before.slice(opened));
}

type Asserted = {
  key: keyof Schedule;
  day: StatedDay;
  time?: string;
  zone?: string;
};

const assertedIn = (text: string, days: StatedDay[]): Asserted[] =>
  assertions.flatMap(({ key, pattern }) =>
    [...text.matchAll(pattern)].flatMap((match) => {
      const day = days.find(
        (stated) => stated.start === match.index + match[0].length,
      );

      return day ? [{ key, day, ...clockAfter(text.slice(day.end)) }] : [];
    }),
  );

const agrees = ({ day, time }: Asserted, scheduled: string) =>
  sameDay(day, scheduled) &&
  (time === undefined || time === inChile(scheduled).time);

function contradictedAssertions(
  tender: Tender,
  sentence: Passage,
  asserted: Asserted[],
): Warning[] {
  return asserted.flatMap((assertion): Warning[] => {
    const scheduled = given(instant, tender.schedule?.[assertion.key]);

    if (scheduled === undefined) return [];

    const { name } = milestones[assertion.key];
    const stated =
      assertion.time === undefined
        ? assertion.day.shown
        : `${assertion.day.shown} a las ${assertion.time}`;
    const citations = [
      cite(sentence),
      { path: `schedule.${assertion.key}`, quote: scheduled },
    ];

    if (assertion.zone !== undefined)
      return [
        {
          severity: "warning",
          role: "procurement",
          description: `La cláusula fija ${name} el ${stated} en hora ${assertion.zone} y el Cronograma el ${shownInstant(scheduled)} en hora de Chile. Abastecimiento debe confirmar que coinciden.`,
          citations,
        },
      ];

    if (agrees(assertion, scheduled)) return [];

    return [
      {
        severity: "warning",
        role: "procurement",
        description: `La cláusula fija ${name} el ${stated} y el Cronograma el ${shownInstant(scheduled)}. Abastecimiento debe confirmar cuál rige.`,
        citations,
      },
    ];
  });
}

function unboundDays(
  tender: Tender,
  sentence: Passage,
  asserted: Asserted[],
  loose: StatedDay[],
): Warning[] {
  const unmatched = milestoneKeys.flatMap((key) => {
    const scheduled = given(instant, tender.schedule?.[key]);

    return scheduled !== undefined &&
      milestones[key].mention.test(sentence.text) &&
      !asserted.some((assertion) => assertion.key === key) &&
      loose.some((day) => !sameDay(day, scheduled))
      ? [{ key, scheduled }]
      : [];
  });

  if (unmatched.length === 0) return [];

  return [
    {
      severity: "warning",
      role: "procurement",
      description: `La cláusula nombra ${unmatched.map(({ key }) => milestones[key].name).join(" y ")} junto a la fecha ${loose.map((day) => day.shown).join(" y ")}, que no coincide con el Cronograma. Abastecimiento debe revisar a qué hito corresponde.`,
      citations: [
        cite(sentence),
        ...unmatched.map(({ key, scheduled }) => ({
          path: `schedule.${key}`,
          quote: scheduled,
        })),
      ],
    },
  ];
}

export function scheduleReferences(tender: Tender): Warning[] {
  return clausesOf(tender)
    .flatMap(({ passage }) => sentences(passage))
    .flatMap((sentence) => {
      const days = daysIn(sentence.text).filter(
        (day) => !boundToPrevious(sentence.text, day),
      );
      const asserted = assertedIn(sentence.text, days);
      const loose = days.filter(
        (day) => !asserted.some((assertion) => assertion.day === day),
      );

      return [
        ...contradictedAssertions(tender, sentence, asserted),
        ...unboundDays(tender, sentence, asserted, loose),
      ];
    });
}

const referenceSources = (tender: Tender) => [
  ...clausesOf(tender).map(({ passage }) => passage),
  ...(tender.requisites ?? []).map((requisite) => ({
    path: `requisites.${requisite.id}.description`,
    text: requisite.description,
  })),
];

const annexReference = /\bAnexo\s+(?:N(?:\.?\s?[°º]|ro\.?|\.)?\s*)?(\d+)\b/gi;
const economicOffer =
  /\boferta\s+econ[oó]mica\b|\bprecio\b|\bmonto\s+(?:total\s+)?ofertad/i;
const economicForm = /econ[oó]mic|precio/i;

type Numbered = ReturnType<typeof numberedAnnexes<Annex>>[number];

const titleOf = ({ annex }: Numbered): Citation => ({
  path: `annexes.${annex.id}.title`,
  quote: annex.title,
});

const holds = ({ annex }: Numbered, subject: string) =>
  [annex.title, ...annex.fields.map((field) => field.label)].some((label) =>
    label.toLowerCase().includes(subject),
  );

function annexClaim(
  sentence: Passage,
  numbered: Numbered[],
  cited: Numbered,
): Warning[] {
  const lower = sentence.text.toLowerCase();
  const titled = numbered.find((entry) => {
    const title = entry.annex.title.toLowerCase();

    return (
      entry.number !== cited.number &&
      lower.includes(title) &&
      !holds(cited, title)
    );
  });
  if (titled)
    return [
      {
        severity: "warning",
        role: "procurement",
        description: `La cláusula nombra «${titled.annex.title}», que es el Anexo N° ${titled.number}, junto al Anexo N° ${cited.number}. Abastecimiento debe revisar a qué Anexo se refiere.`,
        citations: [cite(sentence), titleOf(titled)],
      },
    ];

  return economicOffer.test(sentence.text) &&
    !economicForm.test(cited.annex.title)
    ? [
        {
          severity: "warning",
          role: "procurement",
          description: `La cláusula pide la oferta económica en el Anexo N° ${cited.number}, que es «${cited.annex.title}». Abastecimiento debe revisar dónde se presenta.`,
          citations: [cite(sentence), titleOf(cited)],
        },
      ]
    : [];
}

export function annexReferences(tender: Tender): Warning[] {
  const numbered = numberedAnnexes(tender.annexes ?? []);

  if (numbered.length === 0) return [];

  return referenceSources(tender)
    .flatMap(sentences)
    .flatMap((sentence): Warning[] => {
      const references = [...sentence.text.matchAll(annexReference)].map(
        (match) => Number(match[1]),
      );
      const missing = references.flatMap((number): Warning[] =>
        numbered.some((entry) => entry.number === number)
          ? []
          : [
              {
                severity: "warning",
                role: "procurement",
                description: `La cláusula cita el Anexo N° ${number}, que no existe.`,
                citations: [cite(sentence)],
              },
            ],
      );
      const cited = numbered.find((entry) => entry.number === references[0]);

      if (references.length !== 1 || !cited) return missing;

      return annexClaim(sentence, numbered, cited);
    });
}
