import { z } from "zod";
import { reviewRules } from "./norm";
import {
  allClauses,
  cite,
  clausesOf,
  clp,
  given,
  sentences,
  unconfirmed,
  type Citation,
  type Warning,
  type Passage,
  type Tender,
} from "./passages";

const [bidBondArticle, performanceBondArticle] = reviewRules.guarantees;
const [fineCapArticle] = reviewRules.fineCap;

const standIn = {
  performanceBondFromUtm: 1000,
  performanceBondPercent: { min: 5, max: 30 },
  fineCapPercent: 30,
};

const decimal = (digits: string) => Number(digits.replace(",", "."));

const units = [
  {
    unit: "%",
    pattern: /(\d{1,3}(?:,\d+)?)\s*%/g,
    value: decimal,
    shown: (value: number) => `${clp.format(value)}%`,
  },
  {
    unit: "$",
    pattern:
      /(?:\$|\bCLP)\s*(\d{1,3}(?:\.\d{3})+|\d+)|(\d{1,3}(?:\.\d{3})+|\d+)\s*(?:CLP|pesos)\b/gi,
    value: (digits: string) => Number(digits.replaceAll(".", "")),
    shown: (value: number) => `$${clp.format(value)}`,
  },
  {
    unit: "UF",
    pattern: /(\d+(?:,\d+)?)\s*UF\b/g,
    value: decimal,
    shown: (value: number) => `${clp.format(value)} UF`,
  },
] as const;

type Amount = {
  unit: (typeof units)[number]["unit"];
  value: number;
  shown: string;
  start: number;
  end: number;
};

function amountsIn(text: string): Amount[] {
  return units
    .flatMap(({ unit, pattern, value, shown }) =>
      [...text.matchAll(pattern)].map((match) => {
        const amount = value(match[1] ?? match[2]);

        return {
          unit,
          value: amount,
          shown: shown(amount),
          start: match.index,
          end: match.index + match[0].length,
        };
      }),
    )
    .sort((a, b) => a.start - b.start);
}

const guaranteeKinds = [
  {
    name: "de seriedad de la oferta",
    pattern: /\bseriedad\b/gi,
    article: bidBondArticle,
  },
  {
    name: "de fiel cumplimiento",
    pattern: /\bfiel\s+cumplimiento\b/gi,
    article: performanceBondArticle,
  },
] as const;

type Kind = (typeof guaranteeKinds)[number];

const [, performanceBond] = guaranteeKinds;

const guaranteeWord = /garant[ií]a|boleta|p[oó]liza|vale\s+vista/i;
const negatedObligation =
  /\bno\s+se\s+(?:exigen?|exigir[aá]n?|requieren?|requerir[aá]n?|solicitan?|solicitar[aá]n?)(?!\p{L})|\bno\s+(?:es|ser[aá])\s+obligatori[ao]\b|\bno\s+deber[aá]n?\s+(?:ser\s+)?(?:present|entreg|constitu)\w*/iu;
const waiver =
  /\bno\s+se\s+(?:exig|requ|solicit|pid|ped)\w*|\bsin\s+garant[ií]a|\bno\s+(?:aplica|corresponde)\b|\bexim/i;

const clauseBreak = /,\s*|;\s*|\s+(?=(?:y|ni|o)\s)/g;
const coordinatedWaiver = /^ni\b/i;
const demand =
  /\b(?:exig|requ|solicit|pid|ped|entreg|present|constitu|deb)\w*/i;

type Reading = {
  kind?: Kind;
  required: boolean;
  amounts: Amount[];
  citation: Citation;
};

type Obligation = Omit<Reading, "kind" | "amounts"> & {
  kind: Kind;
  amount?: Amount;
};

const kindsIn = (text: string) =>
  guaranteeKinds
    .flatMap((kind) =>
      [...text.matchAll(kind.pattern)].map((match) => ({
        kind,
        start: match.index,
        end: match.index + match[0].length,
      })),
    )
    .sort((a, b) => a.start - b.start);

function guaranteeSources(tender: Tender) {
  return [
    ...clausesOf(tender).map(({ clause, passage }) => ({
      title: clause.title,
      passage,
    })),
    ...(tender.requisites ?? []).map((requisite) => ({
      title: "",
      passage: {
        path: `requisites.${requisite.id}.description`,
        text: requisite.description,
      },
    })),
  ];
}

type Mention = ReturnType<typeof kindsIn>[number];

function segmentsOf(text: string, mentions: Mention[]) {
  const starts = [
    0,
    ...[...text.matchAll(clauseBreak)].map(
      (mark) => mark.index + mark[0].length,
    ),
  ];
  const clauseAt = (at: number) => starts.findLast((start) => start <= at) ?? 0;

  return mentions.map(({ kind, start }, index) => {
    const next = mentions[index + 1];
    const nextClause = next === undefined ? text.length : clauseAt(next.start);

    return {
      kind,
      text: text
        .slice(
          index === 0 ? 0 : clauseAt(start),
          nextClause > start ? nextClause : next?.start,
        )
        .trim(),
    };
  });
}

function waivedSegments(segments: { text: string }[]) {
  const waived: boolean[] = [];

  segments.forEach(({ text }, index) => {
    waived.push(
      waiver.test(text) ||
        negatedObligation.test(text) ||
        coordinatedWaiver.test(text) ||
        (index > 0 && waived[index - 1] && !demand.test(text)),
    );
  });

  return waived;
}

const distinct = (amounts: Amount[]) =>
  new Set(amounts.map((amount) => amount.shown)).size;

function readings(tender: Tender): Reading[] {
  return guaranteeSources(tender).flatMap(({ title, passage }) => {
    const titled = [...new Set(kindsIn(title).map(({ kind }) => kind))];

    if (titled.length === 0 && kindsIn(passage.text).length === 0) return [];

    return sentences(passage).flatMap((sentence): Reading[] => {
      if (!guaranteeWord.test(`${title} ${sentence.text}`)) return [];

      const mentions = kindsIn(sentence.text);
      const segments =
        mentions.length === 0
          ? [
              {
                kind: titled.length === 1 ? titled[0] : undefined,
                text: sentence.text,
              },
            ]
          : segmentsOf(sentence.text, mentions);
      const waived = waivedSegments(segments);

      return segments.map(({ kind, text }, index) => ({
        kind,
        required: !waived[index],
        amounts: amountsIn(text),
        citation: cite(sentence),
      }));
    });
  });
}

function conflictsOf(kind: Kind, obligations: Obligation[]) {
  const required = obligations.filter((obligation) => obligation.required);
  const waived = obligations.filter((obligation) => !obligation.required);

  return [
    ...required.flatMap((first) =>
      waived.map((other) => ({
        first,
        other,
        description: `Un texto menciona o exige la garantía ${kind.name} y otro dice que no se exige.`,
      })),
    ),
    ...required.flatMap((first, index) =>
      required.slice(index + 1).flatMap((other) =>
        first.amount !== undefined &&
        other.amount?.unit === first.amount.unit &&
        other.amount.value !== first.amount.value
          ? [
              {
                first,
                other,
                description: `La garantía ${kind.name} es de ${first.amount.shown} en un texto y de ${other.amount.shown} en otro.`,
              },
            ]
          : [],
      ),
    ),
  ];
}

function stateContradiction(
  kind: Kind,
  obligations: Obligation[],
  pending: boolean,
): Warning[] {
  const required = obligations.filter((obligation) => obligation.required);
  const [conflict] = conflictsOf(kind, obligations);

  if (conflict) {
    const { first, other, description } = conflict;

    return [
      {
        severity: "warning",
        role: "legal",
        description: `${description} Legal debe precisar cuál rige.`,
        citations: [first.citation, other.citation],
        article: kind.article,
      },
    ];
  }

  return !pending &&
    required.length > 0 &&
    required.every((obligation) => obligation.amount === undefined)
    ? [
        {
          severity: "warning",
          role: "legal",
          description: `La garantía ${kind.name} no indica su monto. Legal debe fijarlo o dejarlo como Pendiente.`,
          citations: required.map((obligation) => obligation.citation),
          article: kind.article,
        },
      ]
    : [];
}

const pendingTitles = (tender: Tender) =>
  allClauses(tender).flatMap(({ clause, words }) =>
    words === undefined ? [clause.title] : [],
  );

export function guarantees(tender: Tender): Warning[] {
  const pending = new Set(
    pendingTitles(tender).flatMap((title) =>
      kindsIn(title).map(({ kind }) => kind),
    ),
  );
  const all = readings(tender);
  const obligations = all.flatMap(({ kind, amounts, ...reading }) =>
    kind && distinct(amounts) <= 1
      ? [{ ...reading, kind, amount: amounts.at(0) }]
      : [],
  );
  const unresolved = all.flatMap((reading): Warning[] =>
    (reading.kind === undefined && reading.amounts.length > 0) ||
    distinct(reading.amounts) > 1
      ? [
          {
            severity: "warning",
            role: "legal",
            description: `No se puede saber a qué garantía corresponde ${reading.amounts.map((amount) => amount.shown).join(" y ")}. Legal debe precisarlo.`,
            citations: [reading.citation],
            article: reading.kind?.article,
          },
        ]
      : [],
  );
  const performance = obligations.filter(
    (obligation) => obligation.kind === performanceBond,
  );
  const utm = given(z.number(), tender.procedure?.utm);
  const missing: Warning[] =
    utm !== undefined &&
    utm >= standIn.performanceBondFromUtm &&
    !pending.has(performanceBond) &&
    !performance.some((obligation) => obligation.required)
      ? [
          {
            severity: "warning",
            role: "legal",
            description: `Ni las Bases ni los Requisitos piden garantía de fiel cumplimiento en una licitación de ${clp.format(utm)} UTM. La exige el umbral provisional de ${clp.format(standIn.performanceBondFromUtm)} UTM, ${unconfirmed}.`,
            citations: [
              { path: "procedure.utm", quote: String(utm) },
              ...performance.map((obligation) => obligation.citation),
            ],
            article: performanceBondArticle,
          },
        ]
      : [];
  const { min, max } = standIn.performanceBondPercent;
  const outOfRange = performance.flatMap(({ amount, citation }): Warning[] =>
    amount?.unit === "%" && (amount.value < min || amount.value > max)
      ? [
          {
            severity: "warning",
            role: "legal",
            description: `La garantía de fiel cumplimiento es de ${amount.shown}, fuera del rango provisional de ${min}% a ${max}% del precio del contrato, ${unconfirmed}.`,
            citations: [citation],
            article: performanceBondArticle,
          },
        ]
      : [],
  );
  const statements = guaranteeKinds.flatMap((kind) =>
    stateContradiction(
      kind,
      obligations.filter((obligation) => obligation.kind === kind),
      pending.has(kind),
    ),
  );

  return [...missing, ...outOfRange, ...statements, ...unresolved];
}

const fines = /\bmultas?\b/i;
const totalScope =
  /\ben\s+conjunto\b|\ben\s+total\b|\bacumulad|\btope\s+(?:total|global)\b/i;
const capWord =
  /\btope\b|\bno\s+(?:podr[aá]n?\s+)?super|\bm[aá]xim|\bl[ií]mite\b|\bhasta\b/i;
const rateWord =
  /\bpor\s+cada\b|\bpor\s+d[ií]a\b|\bdiari[oa]s?\b|\bpor\s+evento\b|\bpor\s+hora\b|\bpor\s+semana\b/i;

type Fine = {
  reads: "cap" | "rate" | "unknown";
  amount: Amount;
  citation: Citation;
};

function finesIn(sentence: Passage): Fine[] {
  const percents = amountsIn(sentence.text).flatMap((amount) =>
    amount.unit === "%" ? [amount] : [],
  );

  return percents.map((amount, index) => {
    const before = sentence.text.slice(
      index === 0 ? 0 : percents[index - 1].end,
      amount.start,
    );
    const after = sentence.text.slice(amount.end, percents[index + 1]?.start);
    const clause = before.slice(
      Math.max(before.lastIndexOf(","), before.lastIndexOf(";")) + 1,
    );
    const reads = totalScope.test(before)
      ? "cap"
      : rateWord.test(after) || rateWord.test(clause)
        ? "rate"
        : capWord.test(before)
          ? "cap"
          : "unknown";

    return { reads, amount, citation: cite(sentence) };
  });
}

export function fineCap(tender: Tender): Warning[] {
  const clauses = clausesOf(tender).flatMap(({ clause, passage }) =>
    fines.test(`${clause.title} ${clause.text}`) ? [passage] : [],
  );
  const stated = clauses.flatMap((passage) =>
    sentences(passage).flatMap(finesIn),
  );
  const caps = stated.filter((fine) => fine.reads === "cap");
  const unknown = stated.filter((fine) => fine.reads === "unknown");
  const pending = pendingTitles(tender).some((title) => fines.test(title));

  if (caps.length > 0)
    return caps.flatMap(({ amount, citation }): Warning[] =>
      amount.value > standIn.fineCapPercent
        ? [
            {
              severity: "warning",
              role: "legal",
              description: `Las multas pueden llegar al ${amount.shown} del precio del contrato, sobre el tope provisional de ${standIn.fineCapPercent}%, ${unconfirmed}.`,
              citations: [citation],
              article: fineCapArticle,
            },
          ]
        : [],
    );

  if (pending) return [];

  if (unknown.length > 0)
    return [
      {
        severity: "warning",
        role: "legal",
        description: `Las Bases fijan multas de ${unknown.map(({ amount }) => amount.shown).join(" y ")} sin decir si es una multa por evento o el tope en conjunto. Legal debe precisarlo.`,
        citations: unknown.map(({ citation }) => citation),
        article: fineCapArticle,
      },
    ];

  if (clauses.length === 0) return [];

  const rates = stated.map(({ citation }) => citation);

  return [
    {
      severity: "warning",
      role: "legal",
      description:
        "Las Bases fijan multas sin un tope en conjunto como porcentaje del precio del contrato. Legal debe fijar el tope o dejarlo como Pendiente.",
      citations: rates.length > 0 ? rates : clauses.map(cite),
      article: fineCapArticle,
    },
  ];
}

const legalSubjects = [
  {
    name: "una multa",
    owner: "multas",
    titled: /\bmultas?\b|\bsanci[oó]n|\bpenalidad/i,
    mention: fines,
  },
  {
    name: "una garantía",
    owner: "garantías",
    titled: guaranteeWord,
    mention: /\bgarant[ií]as?\b/i,
  },
];

export function strayLegalValues(tender: Tender): Warning[] {
  return clausesOf(tender).flatMap(({ clause, passage }) =>
    legalSubjects.flatMap(({ name, owner, titled, mention }): Warning[] => {
      if (titled.test(clause.title)) return [];

      const stated = sentences(passage).filter(
        (sentence) =>
          mention.test(sentence.text) && amountsIn(sentence.text).length > 0,
      );

      return stated.length === 0
        ? []
        : [
            {
              severity: "warning",
              role: "legal",
              description: `La cláusula «${clause.title}» fija ${name} con su monto fuera de las cláusulas de ${owner}: puede haber un segundo valor operativo junto al estructurado. Legal debe dejar uno solo.`,
              citations: stated.map(cite),
            },
          ];
    }),
  );
}
