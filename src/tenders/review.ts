import { z } from "zod";
import {
  minimumTermArticle,
  procedureTiers,
  repealedDecree,
  reviewRules,
} from "./norm";
import { compareInstants, wholeDaysBetween } from "./instants";
import { fineCap, guarantees, strayLegalValues } from "./obligations";
import {
  annexReferences,
  budgetAmount,
  contractDuration,
  leftovers,
  scheduleOrder,
  scheduleReferences,
} from "./contradictions";
import {
  allClauses,
  cite,
  clausesOf,
  clp,
  draftPassages,
  given,
  passages,
  quoteOf,
  sentences,
  shownChileDay,
  unconfirmed,
  type Citation,
  type Draft,
  type Warning,
  type Finding,
  type Passage,
  type Tender,
} from "./passages";
import { buyerRoles, instant, money, text } from "./schema";

type Approval = NonNullable<Tender["approvals"]>[number];
type Criterion = NonNullable<Tender["criteria"]>["items"][number];
type Scoring = { reads: "scores" | "none" | "unclear"; citation: Citation };

const [minimumContentArticle] = reviewRules.minimumContent;
const [criteriaArticle] = reviewRules.criteriaTotal;
const [economicArticle] = reviewRules.economicCriterion;
const [brandArticle] = reviewRules.brandNeutral;

const namedProducts = [
  /\b[Mm]arca\s+(?:registrada\s+)?([A-ZÁÉÍÓÚÑ][\wÁÉÍÓÚÑáéíóúñ-]*)/g,
  /([\wÁÉÍÓÚÑáéíóúñ-]+)\s?[®™]/g,
  /\b[a-záéíóúñ]{3,}\s+([A-Z][\wÁÉÍÓÚÑáéíóúñ-]+\s+(?=[A-Z0-9-]*\d)[A-Z0-9][A-Z0-9-]*)\b/g,
  /\b(?:exig|requier|requerir|solicit)\w*\s+(?:un|una|el|la|los|las)\s+[a-záéíóúñ]{3,}\s+([A-ZÁÉÍÓÚÑ][\wÁÉÍÓÚÑáéíóúñ-]+)/g,
];
const notProducts =
  /^(?:Anexo|Ley|Decreto|Art[ií]culo|Reglamento|Partida|Requisito|Criterio|Cl[aá]usula|Regi[oó]n|Comuna|Provincia|Municipalidad|Chile|Santiago|Norma|NCh|ISO|IEC|IEEE|IP|IK|EN|ASTM|ASME|ANSI|DIN|UNE|SAE|NEMA|UL|CE|Tier|Euro|Etapa|Secci[oó]n|Tabla|Lote|Nivel|Clase|Grado|Categor[ií]a|Tipo|Grupo)\b/;
const equivalent =
  /\bequivalentes?\b|\bo\s+similar(?:es)?\b|\bcalidad\s+(?:igual|equivalente|similar)\s+o\s+superior/i;
const equivalentRefused =
  /\bno\s+se\s+(?:aceptan?|admiten?|permiten?)\s+(?:[\wáéíóúñ]+\s+){0,3}?(?:equivalentes?|similares?)|\bsin\s+equivalentes?/i;
const brandWaived =
  /\bno\s+(?:se\s+)?(?:exig|requier|requerir|solicit|pid|ped)\w*|\bno\s+(?:es|ser[aá])\s+(?:necesari|obligatori|exigible)\w*/i;
const priceVariable =
  /\b(?:precio|monto|valor|costo|importe)s?\b(?:\s+[\wáéíóúñ]+){0,3}?\s+(?:ofertad|ofrecid|propuest)[oa]s?\b|\b(?:precio|monto|valor|costo|importe)s?\s+(?:[\wáéíóúñ]+\s+){0,2}?de\s+(?:la|cada)\s+oferta\b/i;
const priceMention =
  /\bprecio|\bmonto\s+ofertad|\boferta\s+econ[oó]mica|\becon[oó]mic/i;
const priceNegation =
  /\bno\s+(?:se\s+)?(?:considera|eval[uú]a|pondera|incluye|punt[uú]a|toma)\w*|\bsin\s+considerar|\bexcluye/i;
const legalObject =
  /\bpatente\b|declaraci[oó]n\s+jurada|inscripci[oó]n\s+en\s+(?:el\s+)?registro|\bchileproveedores\b|boleta\s+de\s+garant[ií]a|garant[ií]a\s+de\s+seriedad|certificado\s+de\s+(?:vigencia|antecedentes|deuda|cumplimiento)|(?:requisitos|antecedentes|documentos?)\s+(?:formales|legales|administrativos)|cumplimiento\s+(?:de\s+(?:los\s+)?requisitos|legal|normativo|de\s+la\s+(?:ley|normativa))|presenta\w*\s+(?:todos\s+)?(?:los\s+)?antecedentes/i;
const award =
  /\b\d+\s*(?:puntos?|pts?)\b|\bpuntaje\b|\bpuntos?\b|\b\d+\s+si\b|\botorga|\bsuma\b|\basigna/i;
const noPoints =
  /\bno\s+(?:se\s+)?(?:otorga|da|suma|asigna|entrega|recibe|tiene|considera|eval[uú]a|punt[uú]a)\w*|\bsin\s+puntaje/i;
const specificationParts = ["items.", "bases.technical.", "requisites."];

const deferredVerb =
  /\b(?:ser[aá]n?|se)\s+(?:informad|definid|comunicad|indicad|precisad|detallad|establecid|fijad)[oa]s?\b|\bse\s+(?:informar|definir|comunicar|indicar|precisar|detallar|establecer|fijar)[aá]n?(?!\w)/i;
const laterMoment =
  /\b(?:tras|despu[eé]s\s+de|luego\s+de|una\s+vez|posteriormente)\b|\boportunamente\b|\bm[aá]s\s+adelante\b|\ben\s+su\s+oportunidad\b/i;
const undecided = /\b(?:por|a)\s+(?:definir|confirmar|determinar)\b/i;

const defers = (sentence: Passage) =>
  (deferredVerb.test(sentence.text) && laterMoment.test(sentence.text)) ||
  undecided.test(sentence.text);

const pendingClause =
  (side: "administrative" | "technical") => (tender: Tender) =>
    allClauses(tender).some(
      ({ path, words }) =>
        words === undefined && path.startsWith(`bases.${side}.`),
    );

const paymentStated =
  /\btransferencia|\bdep[oó]sito|\bcheque|\bvale\s+vista|\b\d+\s+d[ií]as\b|\bcontra\s+(?:factura|recepci[oó]n)|\bestados?\s+de\s+pago\b|\bmensual/i;

const minimumContent: {
  label: string;
  carries: RegExp;
  owner: NonNullable<Draft["role"]>;
  each?: true;
  stating?: RegExp;
  pending?: (tender: Tender) => boolean;
}[] = [
  {
    label: "la forma de pago",
    carries: /^general\.contract\.paymentTerms$/,
    owner: "procurement",
    stating: paymentStated,
  },
  {
    label: "el contacto del comprador",
    carries: /^general\.buyer\.contact$/,
    owner: "procurement",
  },
  {
    label: "las Partidas",
    carries: /^items\.[^.]+\.description$/,
    owner: "procurement",
    pending: ({ items }) =>
      (items ?? []).some((item) => given(text, item.description) === undefined),
  },
  {
    label: "las especificaciones de la Partida",
    carries: /^items\.[^.]+\.specifications$/,
    owner: "requester",
    each: true,
  },
  { label: "los Requisitos", carries: /^requisites\./, owner: "procurement" },
  {
    label: "los Criterios de evaluación",
    carries: /^criteria\.items\./,
    owner: "procurement",
    pending: ({ criteria }) =>
      criteria?.tieBreak !== undefined &&
      given(z.string(), criteria.tieBreak) === undefined,
  },
  {
    label: "el Cronograma",
    carries: /^schedule\./,
    owner: "procurement",
    pending: ({ schedule }) =>
      Object.values(schedule ?? {}).some(
        (value) => given(instant, value) === undefined,
      ),
  },
  {
    label: "el Presupuesto disponible",
    carries: /^budget\.available$/,
    owner: "finance",
    pending: ({ budget }) =>
      budget !== undefined && given(money, budget.available) === undefined,
  },
  {
    label: "las bases administrativas",
    carries: /^bases\.administrative\.[^.]+\.text$/,
    owner: "procurement",
    pending: pendingClause("administrative"),
  },
  {
    label: "las bases técnicas",
    carries: /^bases\.technical\.[^.]+\.text$/,
    owner: "requester",
    pending: pendingClause("technical"),
  },
  { label: "los Anexos", carries: /^annexes\./, owner: "procurement" },
];

function missingContent(tender: Tender): Draft[] {
  const written = draftPassages(tender);

  return minimumContent.flatMap((content): Draft[] => {
    if (content.pending?.(tender)) return [];

    const carried = written.filter((passage) =>
      content.carries.test(passage.path),
    );

    if (carried.length === 0 && !content.each)
      return [
        {
          severity: "blocking",
          description: `Las Bases no incluyen ${content.label}, parte del contenido mínimo.`,
          citations: [],
          article: minimumContentArticle,
        },
      ];

    const units = content.each
      ? carried.map((passage) => [passage])
      : [carried];

    return units.flatMap((unit): Warning[] => {
      const stated = unit.flatMap(sentences);
      const fixed = stated.some(
        (sentence) => !defers(sentence) || content.stating?.test(sentence.text),
      );

      return fixed
        ? []
        : [
            {
              severity: "warning",
              role: content.owner,
              description: `Las Bases dejan ${content.label} para más adelante, y es parte del contenido mínimo; debe fijarse antes de la visación.`,
              citations: stated.map(cite),
              article: minimumContentArticle,
            },
          ];
    });
  });
}

function criteriaTotal(tender: Tender): Draft[] {
  const items = tender.criteria?.items ?? [];
  const hundredths = items.reduce(
    (total, item) => total + Math.round(item.weight * 100),
    0,
  );

  if (items.length === 0 || hundredths === 10000) return [];

  return [
    {
      severity: "blocking",
      description: `Los Criterios de evaluación suman ${clp.format(hundredths / 100)}%; deben sumar 100%.`,
      citations: items.map((item) => ({
        path: `criteria.items.${item.id}.weight`,
        quote: String(item.weight),
      })),
      article: criteriaArticle,
    },
  ];
}

function tieBreak(tender: Tender): Draft[] {
  if (!tender.criteria || tender.criteria.tieBreak !== undefined) return [];

  return [
    {
      severity: "blocking",
      description: "Los Criterios de evaluación no tienen regla de desempate.",
      citations: [],
      article: criteriaArticle,
    },
  ];
}

const formulaOf = (item: Criterion): Passage[] => {
  const formula = given(text, item.formula);

  return formula === undefined
    ? []
    : [{ path: `criteria.items.${item.id}.formula`, text: formula }];
};

const criterionTexts = (item: Criterion): Passage[] => [
  { path: `criteria.items.${item.id}.name`, text: item.name },
  ...(item.description === undefined
    ? []
    : [
        {
          path: `criteria.items.${item.id}.description`,
          text: item.description,
        },
      ]),
  ...formulaOf(item),
];

const says = (passage: Passage, pattern: RegExp, negation: RegExp) =>
  sentences(passage).some(
    (sentence) => pattern.test(sentence.text) && !negation.test(sentence.text),
  );

function economicCriterion(tender: Tender): Warning[] {
  const items = tender.criteria?.items ?? [];
  const priced = items.some((item) =>
    formulaOf(item).some((formula) =>
      says(formula, priceVariable, priceNegation),
    ),
  );
  const unresolved = items.some((item) => formulaOf(item).length === 0);

  if (items.length === 0 || priced || unresolved) return [];

  const named = items.filter((item) =>
    criterionTexts(item).some((passage) =>
      says(passage, priceMention, priceNegation),
    ),
  );

  if (named.length > 0)
    return named.map((item) => ({
      severity: "warning",
      role: "procurement",
      description: `El criterio «${item.name}» nombra el precio, pero su fórmula no muestra que puntúe el precio ofertado. Abastecimiento debe precisarla.`,
      citations: formulaOf(item).map(cite),
      article: economicArticle,
    }));

  return [
    {
      severity: "warning",
      role: "procurement",
      description:
        "Ninguna fórmula de los Criterios de evaluación muestra que pondere el precio ofertado. Abastecimiento debe confirmar cuál lo pondera.",
      citations: items.flatMap(formulaOf).map(cite),
      article: economicArticle,
    },
  ];
}

function complianceScore(tender: Tender): Warning[] {
  return (tender.criteria?.items ?? []).flatMap((item): Warning[] => {
    if (formulaOf(item).length === 0) return [];

    const read = criterionTexts(item).flatMap((passage) =>
      sentences(passage).flatMap((sentence): Scoring[] => {
        if (!legalObject.test(sentence.text)) return [];

        const citation = cite(sentence);

        if (noPoints.test(sentence.text)) return [{ reads: "none", citation }];

        return passage.path.endsWith(".name") || award.test(sentence.text)
          ? [{ reads: "scores", citation }]
          : [{ reads: "unclear", citation }];
      }),
    );
    const citations = (reads: Scoring["reads"]) =>
      read.flatMap((entry) => (entry.reads === reads ? [entry.citation] : []));

    if (citations("scores").length > 0)
      return [
        {
          severity: "warning",
          role: "procurement",
          description: `El criterio «${item.name}» parece dar puntaje por presentar documentos o cumplir requisitos formales o legales, que se exigen y no se evalúan. Abastecimiento debe revisarlo.`,
          citations: citations("scores"),
          article: economicArticle,
        },
      ];

    return citations("none").length === 0 && citations("unclear").length > 0
      ? [
          {
            severity: "warning",
            role: "procurement",
            description: `El criterio «${item.name}» menciona un requisito formal o legal sin decir si da puntaje. Abastecimiento debe precisarlo.`,
            citations: citations("unclear"),
            article: economicArticle,
          },
        ]
      : [];
  });
}

const evaluationTitle = /evaluaci[oó]n|ponderaci[oó]n|criterios?\b/i;
const evaluationMention =
  /\bpuntajes?\b|\b\d+\s*puntos\b(?!\s+de\b)|\bponderaci[oó]n|\bponderador|\bcriterios?\s+de\s+evaluaci[oó]n|\bevaluaci[oó]n\s+de\s+(?:las?\s+)?(?:ofertas?|propuestas?)|\b(?:se|ser[aá]n?)\s+evaluad[oa]s?\b|\bse\s+evaluar[aá]n?\b/i;

function evaluationMentions(tender: Tender): Warning[] {
  return clausesOf(tender).flatMap(({ clause, passage }): Warning[] => {
    if (evaluationTitle.test(clause.title)) return [];

    const stated = sentences(passage).filter((sentence) =>
      evaluationMention.test(sentence.text),
    );

    return stated.length === 0
      ? []
      : [
          {
            severity: "warning",
            role: "procurement",
            description: `La cláusula «${clause.title}» menciona la evaluación o un puntaje fuera de los Criterios de evaluación, que son la única fuente del puntaje. Abastecimiento debe revisarla.`,
            citations: stated.map(cite),
            article: economicArticle,
          },
        ];
  });
}

function passedClosing(tender: Tender, now: Date) {
  const closing = given(instant, tender.schedule?.closing);

  return closing !== undefined &&
    compareInstants(closing, now.toISOString()) <= 0
    ? closing
    : undefined;
}

function closingDate(tender: Tender, now: Date): Draft[] {
  const closing = passedClosing(tender, now);

  if (closing === undefined) return [];

  return [
    {
      severity: "blocking",
      description: `El cierre de ofertas (${shownChileDay(closing)}) ya pasó y no deja plazo para ofertar.`,
      citations: [{ path: "schedule.closing", quote: closing }],
      article: minimumTermArticle,
    },
  ];
}

function minimumTerm(tender: Tender, now: Date): Warning[] {
  const tier = procedureTiers.find(
    (entry) => entry.type === tender.procedure?.type,
  );
  const publication = given(instant, tender.schedule?.publication);
  const closing = given(instant, tender.schedule?.closing);

  if (
    !tier ||
    publication === undefined ||
    closing === undefined ||
    passedClosing(tender, now) !== undefined
  )
    return [];

  const clock = now.toISOString();
  const start = compareInstants(publication, clock) > 0 ? publication : clock;
  const days = wholeDaysBetween(start, closing);

  if (days >= tier.minDays) return [];

  const term =
    days > 0
      ? `Entre la publicación y el cierre de ofertas hay ${days} días`
      : `El cierre de ofertas (${shownChileDay(closing)}) no deja plazo para ofertar`;

  return [
    {
      severity: "warning",
      role: "legal",
      description: `${term}; el plazo provisional del tramo ${tier.type} es de ${tier.minDays} días desde la publicación, ${unconfirmed}.`,
      citations: [
        { path: "schedule.publication", quote: publication },
        { path: "schedule.closing", quote: closing },
      ],
      article: minimumTermArticle,
    },
  ];
}

function procedureTier(tender: Tender): Warning[] {
  const type = tender.procedure?.type;
  const utm = given(z.number(), tender.procedure?.utm);

  if (utm === undefined) return [];

  const declared = procedureTiers.find((entry) => entry.type === type);
  const expected = procedureTiers.findLast((entry) => entry.fromUtm <= utm);

  if (!declared || !expected || declared.type === expected.type) return [];

  return [
    {
      severity: "warning",
      role: "legal",
      description: `La licitación es ${declared.type}, pero ${clp.format(utm)} UTM corresponden al tramo ${expected.type} según los umbrales provisionales de los tramos, ${unconfirmed}.`,
      citations: [
        { path: "procedure.type", quote: declared.type },
        { path: "procedure.utm", quote: String(utm) },
      ],
    },
  ];
}

const opensEquivalents = (text: string) =>
  equivalent.test(text) && !equivalentRefused.test(text);

function productsIn(sentence: Passage) {
  return namedProducts
    .flatMap((pattern) => [...sentence.text.matchAll(pattern)])
    .filter((found) => !notProducts.test(found[1]))
    .map((found) => ({
      name: found[1],
      at: found.index + found[0].lastIndexOf(found[1]),
    }))
    .sort((a, b) => a.at - b.at)
    .filter((found, index, all) => found.at !== all[index - 1]?.at);
}

function demandedProducts(sentence: Passage) {
  const products = productsIn(sentence);

  return products.filter(({ at }, index) => {
    const previous = products[index - 1];
    const from =
      previous === undefined ? 0 : previous.at + previous.name.length;
    const span = sentence.text.slice(from, products[index + 1]?.at);

    return (
      !opensEquivalents(span) &&
      !brandWaived.test(sentence.text.slice(from, at))
    );
  });
}

function brandNeutral(tender: Tender): Warning[] {
  return passages(tender).flatMap((passage): Warning[] => {
    const specification = specificationParts.some((prefix) =>
      passage.path.startsWith(prefix),
    );
    const parts = sentences(passage);
    const openToAll = parts.some(
      (sentence) =>
        opensEquivalents(sentence.text) && productsIn(sentence).length === 0,
    );

    if (!specification || openToAll) return [];

    const [found] = parts.flatMap((sentence) =>
      demandedProducts(sentence).map(({ name }) => ({ name, sentence })),
    );

    if (!found) return [];

    return [
      {
        severity: "warning",
        role: "requester",
        description: `La especificación nombra «${found.name}» y no dice que acepta equivalentes. El Requirente debe confirmar si exige ese producto o acepta equivalentes.`,
        citations: [cite(found.sentence)],
        article: brandArticle,
      },
    ];
  });
}

const laterNorm = /\b(?:ley|decreto|d\.\s?s\.|resoluci[oó]n|reglamento)\b/i;
const statedYear = /\b(?:19|20)\d{2}\b/;
const otherIssuer =
  /\bministerio\b|\bsubsecretar[ií]a\b|municipal|alcaldici|\bexent[oa]\b/i;

export function decreeIn(quote: string, cited: string) {
  const after = quote.slice(quote.indexOf(cited) + cited.length);
  const next = after.search(laterNorm);
  const tail = next === -1 ? after : after.slice(0, next);
  const year = statedYear.exec(tail)?.[0];
  const repealer = repealedDecree.issuer.test(tail);

  if (
    (year !== undefined && year !== repealedDecree.year) ||
    (!repealer && otherIssuer.test(tail))
  )
    return "other";

  return year === repealedDecree.year && repealer ? "repealed" : "unclear";
}

function repealedNorm(tender: Tender): Warning[] {
  return draftPassages(tender).flatMap((passage): Warning[] => {
    const read = [...passage.text.matchAll(repealedDecree.cited)].map(
      (match) => {
        const citation = quoteOf(passage, match);

        return { citation, decree: decreeIn(citation.quote, match[0]) };
      },
    );
    const found =
      read.find(({ decree }) => decree === "repealed") ??
      read.find(({ decree }) => decree === "unclear");

    if (!found) return [];

    return [
      {
        severity: "warning",
        role: "legal",
        description:
          found.decree === "repealed"
            ? "Cita el D.S. N° 250, de 2004, de Hacienda, que está derogado. Legal debe confirmar qué norma vigente corresponde citar."
            : "Cita un Decreto N° 250 sin fijar su año y quién lo dictó. Si es el D.S. N° 250, de 2004, de Hacienda, está derogado; Legal debe confirmarlo.",
        citations: [found.citation],
      },
    ];
  });
}

const structured = {
  "minimum-content": missingContent,
  "criteria-total": criteriaTotal,
  "tie-break": tieBreak,
  "closing-date": closingDate,
  "schedule-order": scheduleOrder,
} satisfies Record<string, (tender: Tender, now: Date) => Draft[]>;

const readings = {
  "economic-criterion": economicCriterion,
  "compliance-score": complianceScore,
  "evaluation-mention": evaluationMentions,
  "minimum-term": minimumTerm,
  "procedure-tier": procedureTier,
  guarantee: guarantees,
  "fine-cap": fineCap,
  "legal-value": strayLegalValues,
  brand: brandNeutral,
  "repealed-norm": repealedNorm,
  leftover: leftovers,
  "schedule-reference": scheduleReferences,
  "annex-reference": annexReferences,
  "contract-duration": contractDuration,
  "budget-amount": budgetAmount,
} satisfies Record<string, (tender: Tender, now: Date) => Warning[]>;

const describable = text.maxLength ?? Infinity;

const bounded = (description: string) =>
  description.length <= describable
    ? description
    : `${description.slice(0, describable - 1).trimEnd()}…`;

export function reviewTender(tender: Tender, now: Date): Finding[] {
  return Object.entries({ ...structured, ...readings }).flatMap(
    ([rule, check]) =>
      check(tender, now).map((draft, index) => ({
        id: `${rule}-${index + 1}`,
        ...draft,
        description: bounded(draft.description),
      })),
  );
}

const approves = {
  procurement: false,
  requester: true,
  legal: true,
  finance: true,
  "internal-control": true,
  authority: false,
} satisfies Record<Approval["role"], boolean>;

export function approvalList(tender: Tender): Approval[] {
  const recorded = tender.approvals ?? [];

  return buyerRoles.flatMap((role): Approval[] => {
    const latest = recorded.findLast((approval) => approval.role === role);

    if (latest) return [latest];

    return approves[role] ? [{ role, status: "requested" }] : [];
  });
}
