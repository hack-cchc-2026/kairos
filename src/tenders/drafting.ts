import { z } from "zod";
import { citation, type Citation } from "../shared/contracts";
import { regulationArticle, repealedRegulation } from "./norm";
import { screenFields } from "./figures";
import type { Issue } from "./rules";
import {
  id,
  pendingFor,
  placeRef,
  tenderParts,
  text,
  uniqueIds,
  type AnnexField,
  type buyerRoles,
  type PlaceRef,
  type ScalarField,
  type StructuredRef,
} from "./schema";
import { referralWording } from "./referrals";
import { placeText, resolves, typedPlace } from "./sources";

const technicalSubjects = [
  "scope",
  "items",
  "work-plan",
  "waste-disposal",
  "staff",
  "equipment",
  "safety",
  "reporting",
  "other-technical",
] as const;

const administrativeSubjects = [
  "contract-term",
  "schedule",
  "budget",
  "payment",
  "subcontracting",
  "bid-bond",
  "performance-bond",
  "fines",
  "evaluation",
  "termination",
  "other-administrative",
] as const;

const subjects = [...technicalSubjects, ...administrativeSubjects] as const;

export type Subject = (typeof subjects)[number];

const technical: ReadonlySet<Subject> = new Set(technicalSubjects);

const openSubjects: ReadonlySet<Subject> = new Set([
  "other-technical",
  "other-administrative",
]);

export const substituteArticles = {
  schedule: 46,
  "bid-bond": 52,
  evaluation: 55,
  "performance-bond": 121,
  fines: 136,
} as const satisfies Partial<Record<Subject, number>>;

const normProposals = [
  {
    subject: "bid-bond",
    title: "Garantía de seriedad de la oferta",
    article: substituteArticles["bid-bond"],
    task: "Definir si se exige garantía de seriedad de la oferta y fijar su monto y vigencia",
  },
  {
    subject: "performance-bond",
    title: "Garantía de fiel cumplimiento",
    article: substituteArticles["performance-bond"],
    task: "Fijar el monto y la vigencia de la garantía de fiel cumplimiento",
  },
  {
    subject: "fines",
    title: "Multas",
    article: substituteArticles.fines,
    task: "Fijar las multas, su procedimiento de aplicación y su tope",
  },
] as const;

const legalSubjects: ReadonlySet<Subject> = new Set(
  normProposals.map((proposal) => proposal.subject),
);

const annexKinds = [
  "bidder",
  "experience",
  "equipment",
  "economic",
  "declarations",
] as const;

type AnnexKind = (typeof annexKinds)[number];

const subject = z.enum(subjects);

const criterionKeys = ["economic", "experience", "technical"] as const;

const weight = tenderParts.criteria.shape.items.element.shape.weight;

export const draftingInput = z.strictObject({
  weights: z.partialRecord(z.enum(criterionKeys), weight).optional(),
  rubric: z
    .array(
      z
        .strictObject({
          factor: z.string().trim().min(1).max(200),
          points: z.number().int().positive().max(100),
          evidence: z.string().trim().min(1).max(500),
          source: placeRef.optional(),
          award: z
            .discriminatedUnion("kind", [
              z.strictObject({ kind: z.literal("binary") }),
              z.strictObject({
                kind: z.literal("thresholds"),
                thresholds: z
                  .array(
                    z.strictObject({
                      points: z.number().int().positive().max(100),
                      when: z.string().trim().min(1).max(300),
                    }),
                  )
                  .min(1)
                  .max(3)
                  .refine(
                    (levels) =>
                      levels.every(
                        (level, index) =>
                          index === 0 ||
                          level.points > levels[index - 1].points,
                      ),
                    "Cada umbral debe dar más puntos que el anterior.",
                  ),
              }),
            ])
            .optional(),
        })
        .refine(
          ({ points, award }) =>
            award?.kind !== "thresholds" ||
            Math.max(...award.thresholds.map((level) => level.points)) ===
              points,
          {
            path: ["award", "thresholds"],
            message: "El umbral más alto debe dar los puntos del subfactor.",
          },
        ),
    )
    .min(1)
    .max(10)
    .optional(),
  requirement: z.strictObject({
    objective: text,
    scope: text,
    exclusions: z.array(text),
    clauses: z.array(
      z.strictObject({
        subject: subject.exclude(["evaluation"]),
        title: text,
        text,
      }),
    ),
  }),
  items: tenderParts.items,
  previous: z.strictObject({
    clauses: uniqueIds(
      z.strictObject({ id, subject, title: text, text, citation }),
    ),
    annexes: z.array(
      tenderParts.annexes.element.extend({
        kind: z.enum([...annexKinds, "other"]),
        citation,
      }),
    ),
  }),
});

// A saved Ficha may carry open decisions that a complete drafting request cannot supply.
export const preparationInput = draftingInput.extend({
  requirement: tenderParts.requirement.extend({
    clauses: draftingInput.shape.requirement.shape.clauses,
  }),
});

export type DraftingInput = z.infer<typeof preparationInput>;

type Bases = z.infer<typeof tenderParts.bases>;
type Clause = Bases["technical"][number];
type Origin = Clause["origin"];
type Candidate = { subject: Subject; clause: Omit<Clause, "id"> };
type PreviousClause = DraftingInput["previous"]["clauses"][number];
type Requisites = z.infer<typeof tenderParts.requisites>;
type Criteria = z.infer<typeof tenderParts.criteria>;
type Annexes = z.infer<typeof tenderParts.annexes>;
type TechnicalOffer = z.infer<typeof tenderParts.technicalOffer>;

export type Conflict = {
  clauseId: string;
  subject: Subject;
  citation: Citation;
  winner: "requirement" | "regulation";
  proposal?: "requirement";
};

export type Draft = {
  parts: {
    requisites: Requisites;
    criteria: Criteria;
    bases: Bases;
    annexes: Annexes;
    technicalOffer: TechnicalOffer;
  };
  conflicts: Conflict[];
};

const criterionIds = {
  economic: "c-economic",
  experience: "c-experience",
  technical: "c-technical",
} as const satisfies Record<(typeof criterionKeys)[number], string>;

const evaluationArticle = regulationArticle(substituteArticles.evaluation);

type Formula = Criteria["items"][number]["formula"];

type Factor = NonNullable<DraftingInput["rubric"]>[number];

type Offer = { annexes: Annexes; technicalOffer: TechnicalOffer };

function placeOf(source: Factor["source"], offer: Offer) {
  return source === undefined || !resolves(source, offer)
    ? undefined
    : placeText[source.kind](source.id);
}

const lacks = (place: string | undefined, award: Factor["award"]) => [
  ...(place === undefined
    ? [
        "el tipo y el id del campo de Anexo, el Anexo o la sección de la oferta técnica del borrador donde la oferta acredita su evidencia",
      ]
    : []),
  ...(award === undefined
    ? ["decir si da todos sus puntos o ninguno, o cuántos por umbral"]
    : []),
];

type Award = NonNullable<Factor["award"]>;

const rule = (factor: Factor, award: Award, place: string) =>
  award.kind === "binary"
    ? factor.factor +
      ": " +
      factor.points +
      " puntos si " +
      place +
      " acredita " +
      factor.evidence +
      ", y 0 puntos si no."
    : factor.factor +
      ", según " +
      factor.evidence +
      " en " +
      place +
      ", da una sola vez los puntos del umbral más alto que cumple, y 0 puntos si no cumple ninguno: " +
      award.thresholds
        .map((level) => level.points + " puntos si " + level.when)
        .join("; ") +
      ".";

function scoring(
  factor: Factor,
  offer: Offer,
): { kind: "rule" | "missing"; text: string } {
  const place = placeOf(factor.source, offer);
  const { award } = factor;

  if (place === undefined || award === undefined)
    return {
      kind: "missing",
      text:
        "al subfactor «" +
        factor.factor +
        "» le falta " +
        lacks(place, award).join(", y "),
    };

  return { kind: "rule", text: rule(factor, award, place) };
}

type Score = { formula: Formula; sources?: PlaceRef[] };

function technicalScore(rubric: DraftingInput["rubric"], offer: Offer): Score {
  if (rubric === undefined)
    return {
      formula: pendingFor(
        "procurement",
        "Definir la pauta del Criterio Propuesta técnica conforme al " +
          evaluationArticle +
          ": sus subfactores, los puntos de cada uno, el campo, el Anexo o la sección de la oferta técnica donde la oferta acredita su evidencia, y si da todos sus puntos o ninguno, o cuántos por umbral.",
      ),
    };

  const scored = rubric.map((factor) => scoring(factor, offer));
  const missing = scored.flatMap((entry) =>
    entry.kind === "missing" ? [entry.text] : [],
  );

  if (missing.length > 0)
    return {
      formula: pendingFor(
        "procurement",
        "Completar la pauta del Criterio Propuesta técnica conforme al " +
          evaluationArticle +
          ": " +
          missing.join("; ") +
          ".",
      ),
    };

  const total = rubric.reduce((sum, factor) => sum + factor.points, 0);

  return {
    formula:
      "(puntos obtenidos / " +
      total +
      ") × 100. " +
      scored.map((entry) => entry.text).join(" "),
    sources: [
      ...new Map(
        rubric.flatMap(({ source }) =>
          source === undefined
            ? []
            : [
                [
                  source.kind + " " + source.id,
                  { kind: source.kind, id: source.id },
                ],
              ],
        ),
      ).values(),
    ],
  };
}

const criterionTable = [
  {
    key: "economic",
    name: "Oferta económica",
    score: () => ({
      formula:
        "(menor monto total ofertado / monto total de la oferta) × 100. El monto total de una oferta es la suma, en cada Partida, del precio unitario neto de su oferta económica por la cantidad publicada. Si el menor monto total es cero, las ofertas de monto total cero obtienen 100 puntos y las demás, 0.",
    }),
  },
  {
    key: "experience",
    name: "Experiencia",
    score: () => ({
      formula:
        "(servicios similares acreditados / máximo acreditado entre los oferentes) × 100. Si ningún oferente acredita servicios similares, todos obtienen 0 puntos.",
    }),
  },
  { key: "technical", name: "Propuesta técnica", score: technicalScore },
] as const satisfies readonly {
  key: (typeof criterionKeys)[number];
  name: string;
  score: (rubric: DraftingInput["rubric"], offer: Offer) => Score;
}[];

const technicalSections = (): TechnicalOffer => [
  {
    id: "metodologia",
    title: "Metodología y programa de trabajo",
    criterionId: criterionIds.technical,
    guidance:
      "Secuencia de faenas, frecuencia y recursos asignados a cada Partida.",
  },
  {
    id: "seguridad",
    title: "Plan de seguridad y prevención de riesgos",
    criterionId: criterionIds.technical,
    guidance: "Riesgos de cada faena y medidas para controlarlos.",
  },
];

const asked = (
  key: string,
  label: string,
  type: ScalarField["type"],
): ScalarField => ({ id: key, label, type, required: true });

type Form = {
  title: string;
  fields: AnnexField[];
};

const annexForms: {
  kind: AnnexKind;
  title: string;
  fields: () => AnnexField[];
}[] = [
  {
    kind: "bidder",
    title: "Identificación del oferente",
    fields: () => [
      asked("razon-social", "Razón social", "text"),
      asked("rut", "RUT", "text"),
      asked("domicilio", "Domicilio", "text"),
      asked("representante", "Nombre del representante legal", "text"),
      asked("rut-representante", "RUT del representante legal", "text"),
      asked("correo", "Correo electrónico", "text"),
      { id: "telefono", label: "Teléfono", type: "text", required: false },
    ],
  },
  {
    kind: "experience",
    title: "Experiencia del oferente",
    fields: () => [
      {
        id: "servicios-similares",
        label: "Servicios similares ejecutados",
        type: "table",
        required: false,
        criterionId: criterionIds.experience,
        columns: [
          asked("mandante", "Mandante", "text"),
          asked("servicio", "Servicio", "text"),
          asked("inicio", "Fecha de inicio", "date"),
          asked("termino", "Fecha de término", "date"),
          {
            id: "contacto",
            label: "Contacto del mandante",
            type: "text",
            required: false,
          },
        ],
      },
    ],
  },
  {
    kind: "equipment",
    title: "Maquinaria y equipos",
    fields: () => [
      {
        id: "maquinaria",
        label: "Maquinaria y equipos destinados al servicio",
        type: "table",
        required: true,
        criterionId: criterionIds.technical,
        columns: [
          asked("equipo", "Equipo", "text"),
          asked("cantidad", "Cantidad", "number"),
          asked("propia", "Propia", "boolean"),
          {
            id: "anio",
            label: "Año de fabricación",
            type: "number",
            required: false,
          },
        ],
      },
    ],
  },
  {
    kind: "declarations",
    title: "Declaraciones juradas",
    fields: () => [
      asked("acepta-bases", "Declara conocer y aceptar las bases", "boolean"),
      asked(
        "sin-inhabilidades",
        "Declara no estar afecto a inhabilidades para contratar con el Estado",
        "boolean",
      ),
      asked(
        "conoce-lugares",
        "Declara conocer los lugares donde se presta el servicio",
        "boolean",
      ),
      asked("pacto-integridad", "Acepta el pacto de integridad", "boolean"),
    ],
  },
];

const precedence = [
  "requirement",
  "regulation",
  "previous-tender",
] as const satisfies readonly Origin["kind"][];

const clauseLength = text.maxLength ?? Infinity;

const startsPiece = /[^\s.,;:!?)\]»”…\uDC00-\uDFFF]/;

const spaceBeforePiece = new RegExp("\\s(?=" + startsPiece.source + ")", "g");

const punctuationRun = 100;

function cutAt(words: string) {
  const space = [...words.slice(0, clauseLength + 2).matchAll(spaceBeforePiece)]
    .map((match) => match.index)
    .findLast((index) => index > 0 && index <= clauseLength);

  if (space !== undefined) return space;

  for (let cut = clauseLength; cut > clauseLength - punctuationRun; cut -= 1)
    if (startsPiece.test(words.charAt(cut))) return cut;

  return clauseLength;
}

function pieces(words: string): string[] {
  const split: string[] = [];
  let rest = words;

  while (rest.length > clauseLength) {
    const cut = cutAt(rest);

    split.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut).trimStart();
  }

  return [...split, rest];
}

const evaluationTitle =
  /^\W*evaluaci[oó]n\W*$|^(?=.*evaluaci[oó]n).*(?:oferta|propuesta|criterio|factor|adjudicaci)/i;

const evaluationTerms =
  /criterios? de evaluaci|factor(?:es)? de evaluaci|subfactor|ponderaci[oó]n|ponderador|se pondera/i;

const scoringSignal = /\bpuntos?\b|puntaje|pondera|\d\s*(?:%|por ciento)/i;

const scoringContext =
  /\bpuntos?\b|puntaje|pondera|evaluaci[oó]n de (?:las )?ofertas/i;

const criterionName =
  /precio|oferta econ[oó]mica|experiencia|propuesta t[eé]cnica|plazo de entrega|calidad t[eé]cnica/gi;

const score = /(\d+(?:[.,]\d+)?)\s*(?:%|por ciento|puntos)/gi;

const beside = /^(?:[\s,;:\/|()=.–—-]|\by\b|\be\b)*$/i;

const sentenceEnd = /(?<!\d)[.!?;](?!\d)|\n/;

type Mark =
  | { kind: "name"; at: number; end: number; name: string }
  | { kind: "score"; at: number; end: number; hundredths: number };

const marks = (words: string) =>
  [
    ...[...words.matchAll(criterionName)].map((match): Mark => ({
      kind: "name",
      at: match.index,
      end: match.index + match[0].length,
      name: match[0].toLowerCase(),
    })),
    ...[...words.matchAll(score)].map((match): Mark => ({
      kind: "score",
      at: match.index,
      end: match.index + match[0].length,
      hundredths: Math.round(Number(match[1].replace(",", ".")) * 100),
    })),
  ].toSorted((a, b) => a.at - b.at);

function weighs(group: Mark[]) {
  const names = new Set(
    group.flatMap((mark) => (mark.kind === "name" ? [mark.name] : [])),
  );
  const scores = group.flatMap((mark) =>
    mark.kind === "score" ? [mark.hundredths] : [],
  );

  return (
    names.size >= 2 &&
    scores.length >= 2 &&
    scores.reduce((total, hundredths) => total + hundredths, 0) === 10000
  );
}

function runs(words: string) {
  const found = marks(words);
  const starts = found.flatMap((mark, index) =>
    index === 0 || !beside.test(words.slice(found[index - 1].end, mark.at))
      ? [index]
      : [],
  );

  return starts.map((start, index) => found.slice(start, starts[index + 1]));
}

const schedulesCriteria = (words: string) =>
  runs(words).some(weighs) ||
  words
    .split(sentenceEnd)
    .some(
      (sentence) => scoringContext.test(sentence) && weighs(marks(sentence)),
    );

function evaluates(title: string, words: string) {
  const whole = title + "\n" + words;

  return (
    evaluationTerms.test(whole) ||
    schedulesCriteria(whole) ||
    (evaluationTitle.test(title) && scoringSignal.test(words))
  );
}

const evaluationPending = (words: string) =>
  pendingFor(
    "procurement",
    "La cláusula fija la evaluación de las ofertas por su cuenta, y los ponderadores de los Criterios son su única fuente conforme al " +
      evaluationArticle +
      ". Confirmar los ponderadores de los Criterios y retirar la cláusula. Dice: «" +
      words +
      "».",
  );

function candidateArticle(subject: Subject) {
  const articles: Partial<Record<Subject, number>> = substituteArticles;
  const article = articles[subject];

  return article === undefined ? undefined : regulationArticle(article);
}

const rewrite = (words: string) =>
  pendingFor(
    "legal",
    "La cláusula cita el Decreto N° 250, derogado, y no se publica con su texto. Redactarla de nuevo, con su título, conforme al artículo del reglamento vigente que la reemplace. Decía: «" +
      words +
      "».",
  );

const citedIn = (title: string, words: string) =>
  (repealedRegulation.exec(title) ?? repealedRegulation.exec(words))?.[0];

function reading(
  title: string,
  words: string,
): (piece: string) => Clause["text"] {
  if (evaluates(title, words)) return evaluationPending;

  return citedIn(title, words) === undefined ? (piece) => piece : rewrite;
}

function fromRequirement(subject: Subject, title: string, words: string) {
  const text = reading(title, words);

  return pieces(words).map((piece): Candidate => ({
    subject,
    clause: { title, text: text(piece), origin: { kind: "requirement" } },
  }));
}

type Referral = {
  refersTo: StructuredRef;
  owner: (typeof buyerRoles)[number];
  holds: string;
};

const referrals: Partial<Record<Subject, Referral>> = {
  items: {
    refersTo: "items",
    owner: "requester",
    holds: "el listado de Partidas",
  },
  schedule: {
    refersTo: "schedule",
    owner: "procurement",
    holds: "el cronograma de la Licitación",
  },
  "contract-term": {
    refersTo: "general.contract.durationMonths",
    owner: "requester",
    holds: "el plazo del contrato en los datos generales de la Licitación",
  },
  budget: {
    refersTo: "budget.available",
    owner: "finance",
    holds: "el presupuesto disponible de la Licitación",
  },
};

const referringTo = (refersTo: StructuredRef) => ({
  ...referralWording[refersTo],
  refersTo,
});

type SourceOrigin = Exclude<Origin, { kind: "regulation" }>;

const sourceName: Record<SourceOrigin["kind"], string> = {
  requirement: "del Requerimiento",
  "previous-tender": "de la Licitación anterior",
};

function referring(
  subject: Subject,
  referral: Referral,
  stated: { title: string; text: string },
  origin: SourceOrigin,
): Candidate {
  return {
    subject,
    clause: {
      ...referringTo(referral.refersTo),
      origin: {
        ...origin,
        stated: {
          title: stated.title,
          text: stated.text,
          confirmed: pendingFor(
            referral.owner,
            "Las Bases remiten a " +
              referral.holds +
              " y no publican la cláusula «" +
              stated.title +
              "» " +
              sourceName[origin.kind] +
              ". Confirmar que " +
              referral.holds +
              " recoge lo que corresponde, o corregirlo. La cláusula dice: «" +
              stated.text +
              "».",
          ),
        },
      },
    },
  };
}

function scopeClauses({
  objective,
  scope,
  exclusions,
}: DraftingInput["requirement"]) {
  const title = "Objeto y alcance del servicio";
  const parts = [objective, scope];
  if (!Array.isArray(exclusions)) parts.push(exclusions);
  else if (exclusions.length)
    parts.push("Quedan fuera del servicio: " + exclusions.join("; ") + ".");

  const words = parts.filter((part) => typeof part === "string").join(" ");
  const clauses = words ? fromRequirement("scope", title, words) : [];
  for (const text of parts.filter((part) => typeof part !== "string")) {
    clauses.push({
      subject: "scope",
      clause: { title, text, origin: { kind: "requirement" } },
    });
  }
  return clauses;
}

function requirementCandidates({ requirement }: DraftingInput): Candidate[] {
  const scope = scopeClauses(requirement);
  const stipulations = requirement.clauses.flatMap((stipulation) => {
    if (legalSubjects.has(stipulation.subject)) return [];

    const referral = referrals[stipulation.subject];

    return referral === undefined
      ? fromRequirement(
          stipulation.subject,
          stipulation.title,
          stipulation.text,
        )
      : [
          referring(stipulation.subject, referral, stipulation, {
            kind: "requirement",
          }),
        ];
  });
  const listed = stipulations.some(
    (candidate) => candidate.subject === "items",
  );
  const partidas: Candidate[] = listed
    ? []
    : [
        {
          subject: "items",
          clause: {
            ...referringTo("items"),
            origin: { kind: "requirement" },
          },
        },
      ];

  return [...scope, ...partidas, ...stipulations];
}

function previousOrigin(clause: PreviousClause): SourceOrigin {
  const { subject, title, text } = clause;
  const citation = { ...clause.citation };
  const cited = citedIn(title, text);

  return cited === undefined
    ? { kind: "previous-tender", citation }
    : {
        kind: "previous-tender",
        citation,
        repealed: {
          cited,
          article:
            candidateArticle(subject) ??
            pendingFor(
              "legal",
              "La cláusula cita el Decreto N° 250, derogado, y la tabla sustituta no tiene el artículo vigente para su materia. Indicar el artículo del reglamento vigente que la reemplaza.",
            ),
        },
      };
}

function previousCandidate(clause: PreviousClause): Candidate {
  const { subject, title, text } = clause;
  const referral = referrals[subject];

  if (referral !== undefined)
    return referring(subject, referral, clause, previousOrigin(clause));

  return {
    subject,
    clause: {
      title,
      text: reading(title, text)(text),
      origin: previousOrigin(clause),
    },
  };
}

const previousCandidates = ({ previous }: DraftingInput) =>
  previous.clauses.map(previousCandidate);

function legalValues({ requirement }: DraftingInput): Candidate[] {
  return normProposals.map((proposal): Candidate => {
    const proposed = requirement.clauses.flatMap((stipulation) =>
      stipulation.subject === proposal.subject
        ? ["«" + stipulation.title + ": " + stipulation.text + "»"]
        : [],
    );

    return {
      subject: proposal.subject,
      clause: {
        title: proposal.title,
        text: pendingFor(
          "legal",
          proposal.task +
            " conforme al " +
            regulationArticle(proposal.article) +
            ". La tabla sustituta de normas no trae valores verificados." +
            (proposed.length === 0
              ? ""
              : " El Requerimiento propone: " + proposed.join("; ") + "."),
        ),
        origin: {
          kind: "regulation",
          article: regulationArticle(proposal.article),
        },
      },
    };
  });
}

const evaluationCandidate = (): Candidate => ({
  subject: "evaluation",
  clause: {
    title: "Evaluación de las ofertas",
    text: "Las ofertas se evalúan con los Criterios de evaluación de esta Licitación, cada uno con el ponderador y la fórmula que allí se fijan, y los empates se resuelven con la regla de desempate de los mismos Criterios.",
    origin: { kind: "regulation", article: evaluationArticle },
  },
});

function winners(candidates: Candidate[]) {
  const winner = new Map<Subject, Origin["kind"]>();

  for (const candidate of candidates) {
    const kind = candidate.clause.origin.kind;
    const current = winner.get(candidate.subject);

    if (
      !openSubjects.has(candidate.subject) &&
      (current === undefined ||
        precedence.indexOf(kind) < precedence.indexOf(current))
    )
      winner.set(candidate.subject, kind);
  }

  return winner;
}

const numbered = (prefix: string, candidates: Candidate[] = []) =>
  candidates.map((candidate, index): Clause => ({
    id: prefix + (index + 1),
    ...candidate.clause,
  }));

export const tieBreak =
  "En caso de empate, se adjudica a la oferta con mayor puntaje en el Criterio de mayor ponderador y, si persiste, en cada Criterio siguiente de mayor a menor ponderador, primero el que aparece antes en la lista cuando dos tienen el mismo; si persiste, a la oferta ingresada primero en el portal.";

function evaluation(
  { weights, rubric }: DraftingInput,
  offer: Offer,
): Criteria {
  const items = criterionTable.flatMap((criterion) => {
    const given = weights?.[criterion.key];

    return given === undefined
      ? []
      : [
          {
            id: criterionIds[criterion.key],
            name: criterion.name,
            weight: given,
            ...criterion.score(rubric, offer),
          },
        ];
  });
  const hundredths = items.reduce(
    (total, item) => total + Math.round(item.weight * 100),
    0,
  );

  if (hundredths === 10000) return { items, tieBreak };

  const reason =
    (items.length === 0
      ? "No hay ponderadores"
      : "Los ponderadores dados suman " + hundredths / 100) +
    ". Fijar los de los Criterios " +
    new Intl.ListFormat("es").format(
      criterionTable.map((criterion) => criterion.name),
    ) +
    " para que sumen 100, conforme al " +
    evaluationArticle +
    ".";

  return { items: [], tieBreak: pendingFor("procurement", reason) };
}

function linkedTo(drafted: ReadonlySet<string>) {
  const links = (criterionId?: string) =>
    criterionId !== undefined && drafted.has(criterionId);
  const scalar = (field: ScalarField): ScalarField =>
    links(field.criterionId)
      ? field
      : {
          id: field.id,
          label: field.label,
          type: field.type,
          required: field.required,
        };

  return (field: AnnexField): AnnexField => {
    if (field.type !== "table") return scalar(field);

    const table = {
      id: field.id,
      label: field.label,
      type: field.type,
      required: field.required,
      columns: field.columns.map(scalar),
    };

    return links(field.criterionId)
      ? { ...table, criterionId: field.criterionId }
      : table;
  };
}

function firstById(fields: AnnexField[]) {
  const byId = new Map<string, AnnexField>();

  for (const field of fields)
    if (!byId.has(field.id)) byId.set(field.id, field);

  return [...byId.values()];
}

type PreviousAnnex = DraftingInput["previous"]["annexes"][number];

function draftAnnexes({ previous, items }: DraftingInput): Annexes {
  const partidas = new Set(items.map((item) => item.id));
  const unlinked = linkedTo(new Set());
  const carried = (annex: PreviousAnnex) =>
    screenFields(annex.fields, partidas, annex).kept.map(unlinked);
  const forms = annexForms.map((form): Form => ({
    title: form.title,
    fields: firstById([
      ...form.fields(),
      ...previous.annexes.flatMap((annex) =>
        annex.kind === form.kind ? carried(annex) : [],
      ),
    ]),
  }));
  const others = previous.annexes.flatMap((annex): Form[] =>
    annex.kind === "other"
      ? [{ title: annex.title, fields: carried(annex) }]
      : [],
  );
  const annexes: Annexes = [];

  for (const { title, fields } of [...forms, ...others]) {
    const id = "anexo-" + (annexes.length + 1);
    const { kept } = screenFields(fields, partidas, { id, title });

    if (kept.length > 0) annexes.push({ id, title, fields: kept });
  }

  return annexes;
}

export function unfedCriteria(criteria: Criteria, offer: Offer): Issue[] {
  const fed = new Set<string | undefined>([
    criterionIds.economic,
    ...offer.annexes.flatMap((annex) =>
      annex.fields.flatMap((field) => [
        field.criterionId,
        ...(field.type === "table"
          ? field.columns.map((column) => column.criterionId)
          : []),
      ]),
    ),
    ...offer.technicalOffer.map((section) => section.criterionId),
  ]);
  const sourced = (criterion: Criteria["items"][number]) =>
    (criterion.sources ?? []).some((source) => {
      const place = typedPlace(source);

      return place !== undefined && resolves(place, offer);
    });

  return criteria.items.flatMap((criterion) =>
    fed.has(criterion.id) || sourced(criterion)
      ? []
      : [
          {
            path: "criteria.items." + criterion.id,
            message:
              "El criterio «" +
              criterion.name +
              "» no tiene un campo de Anexo, una sección de la oferta técnica ni un lugar de evidencia que lo alimente.",
          },
        ],
  );
}

function draftClauses(input: DraftingInput) {
  const legal = legalValues(input);
  const competing = [
    ...requirementCandidates(input),
    evaluationCandidate(),
    ...previousCandidates(input),
  ];
  const winner = winners([...competing, ...legal]);
  const kept = [
    ...competing.filter(
      (candidate) =>
        openSubjects.has(candidate.subject) ||
        winner.get(candidate.subject) === candidate.clause.origin.kind,
    ),
    ...legal,
  ].toSorted(
    (a, b) => subjects.indexOf(a.subject) - subjects.indexOf(b.subject),
  );
  const byPart = Object.groupBy(kept, (candidate) =>
    technical.has(candidate.subject) ? "technical" : "administrative",
  );
  const proposed = new Set<Subject>(
    input.requirement.clauses.flatMap((stipulation) =>
      legalSubjects.has(stipulation.subject) ? [stipulation.subject] : [],
    ),
  );
  const conflicts = input.previous.clauses.flatMap((clause): Conflict[] => {
    const kind = winner.get(clause.subject);

    if (kind === undefined || kind === "previous-tender") return [];

    const conflict = {
      clauseId: clause.id,
      subject: clause.subject,
      citation: { ...clause.citation },
      winner: kind,
    };

    return proposed.has(clause.subject)
      ? [{ ...conflict, proposal: "requirement" }]
      : [conflict];
  });
  const bases: Bases = {
    technical: numbered("t", byPart.technical),
    administrative: numbered("a", byPart.administrative),
  };

  return { bases, conflicts };
}

export function draftBases(input: DraftingInput): Draft {
  const offer = {
    annexes: draftAnnexes(input),
    technicalOffer: technicalSections(),
  };
  const criteria = evaluation(input, offer);
  const drafted = new Set<string>(criteria.items.map((item) => item.id));
  const linked = linkedTo(drafted);
  const { bases, conflicts } = draftClauses(input);

  return {
    parts: {
      requisites: [
        {
          id: "r1",
          stage: "offer",
          category: "administrative",
          description:
            "Presentar cada Anexo de esta Licitación con todos sus campos obligatorios.",
        },
        {
          id: "r2",
          stage: "offer",
          category: "economic",
          description:
            "Ofertar un precio unitario neto por cada Partida en la oferta económica.",
        },
      ],
      criteria,
      bases,
      annexes: offer.annexes.map((annex) => ({
        ...annex,
        fields: annex.fields.map(linked),
      })),
      technicalOffer: offer.technicalOffer.filter((section) =>
        drafted.has(section.criterionId),
      ),
    },
    conflicts,
  };
}
