import { currentReview, preparation } from "../offers/stages";
import type { OfferView } from "../server/offer-thread";
import type { OfferDocument } from "../offers/schema";
import { blockersOf, partTitles } from "../offers/view";
import type { OfferPart } from "../shared/writers";
import { viabilityParts, type Area } from "../offers/viability";
import { instant, type PublicTender } from "../tenders/schema";
import {
  annexSections,
  citedReplies,
  clauseSection,
  count,
  draftEntry,
  draftOutline,
  excerpt,
  filed,
  pagePlace,
  uploadedFiles,
  shownText,
  type Outline,
} from "./common";
import { fichaOutline } from "./ficha";
import type { Entry, Graph, GraphNode, Section, Stage } from "./model";
import { isClosed, phaseOf } from "./phase";
import { publicationsOf, publishedBases, publishedOutlines } from "./published";
import { stagesOf, type Rule } from "./stages";
import type { Side, WorkspaceInput } from "./workspace";

const areaTitles = {
  legal: "Legal",
  economic: "Económica",
  technical: "Técnica",
} satisfies Record<Area, string>;
const verdicts = {
  viable: "Viable",
  "viable-with-pending": "Viable con pendientes",
  "not-viable": "No viable",
} as const;

// The only reader of the Viabilidad: the areas written so far, in the order
// the person reads them. The recommendation is the server's (ADR 0046).
const viabilityOf = (data: OfferDocument) =>
  (["legal", "economic", "technical"] as const).flatMap((area) => {
    const part = data[viabilityParts[area]];

    return part ? [{ area, title: areaTitles[area], ...part }] : [];
  });

type PlanInput = Pick<
  OfferView,
  "status" | "issues" | "data" | "tender" | "recommendation"
>;

type Part = "annexes" | "technical" | "apu" | "economic";

const inParts = (path: string, parts: Part[]) =>
  parts.some((part) => path === part || path.startsWith(part + "."));

// A Pendiente in the parts waits for the person. Something missing or refused
// waits for Bob or the rules, not for them.
function pendingIn(offer: PlanInput, parts: Part[]) {
  const issues = offer.issues.filter(({ path }) => inParts(path, parts));
  const [first, ...rest] = blockersOf(offer.tender, offer.data, issues).filter(
    (block) => block.kind === "pending",
  );

  if (!first) return null;

  const more = rest.length > 0 ? ` (y ${rest.length} más)` : "";

  return `Pendiente en ${first.place}: ${first.reason}${more}`;
}

// The stage's steps are the sections of its first part. The Oferta económica
// also needs each Partida's APU, so its stage covers both parts.
const partRule = (
  id: string,
  name: string,
  short: string,
  parts: [Part, ...Part[]],
): Rule<PlanInput> => ({
  id,
  name,
  short,
  steps: { document: "offer", prefix: parts[0] + "." },
  // A missing part is itself an issue at its path.
  done: (offer) => !offer.issues.some(({ path }) => inParts(path, parts)),
  waiting: (offer) => pendingIn(offer, parts),
});

type Report = "buyerReview" | "bidderReview";

function reviewRule(id: Report, name: string, short: string): Rule<PlanInput> {
  return {
    id,
    name,
    short,
    steps: null,
    done: ({ data, issues }) => currentReview(data, issues, id),
    waiting: () => null,
  };
}

function sendDecision({ issues }: PlanInput) {
  if (!issues.length)
    return "Nada bloquea la Oferta: léela y envíala desde la pestaña Oferta.";
  const acknowledgments = issues.filter((issue) =>
    issue.path.startsWith("buyerReview."),
  );
  if (acknowledgments.length !== issues.length) return null;
  return (
    "Reconoce " +
    count(
      acknowledgments.length,
      "hallazgo de admisibilidad",
      "hallazgos de admisibilidad",
    ) +
    " en Oferta antes de enviar."
  );
}

const rules: Rule<PlanInput>[] = [
  {
    id: "opportunity",
    name: "Analizar la oportunidad",
    short: "Oportunidad",
    steps: { document: "offer", prefix: "viability." },
    done: (offer) => offer.recommendation !== null,
    waiting: () => null,
  },
  {
    id: "bases",
    name: "Revisar bases",
    short: "Bases",
    steps: { document: "tender-bases" },
    done: (offer) => offer.data.doubts !== undefined,
    waiting: () => null,
  },
  partRule("annexes", "Preparar anexos", "Anexos", ["annexes"]),
  partRule("technical", "Oferta técnica", "Técnica", ["technical"]),
  partRule("economic", "Oferta económica", "Económica", ["economic", "apu"]),
  reviewRule("buyerReview", "Revisión del comité", "Comité"),
  reviewRule("bidderReview", "Revisión de la empresa", "Empresa"),
  {
    id: "final",
    name: "Preparar el envío",
    short: "Envío",
    steps: null,
    done: (offer) => offer.status === "submitted",
    waiting: sendDecision,
  },
];

function reviewReason(report: OfferDocument[Report]) {
  return report
    ? "Revisión vencida por cambios en la Oferta. Pide ambas revisiones de nuevo."
    : "En Oferta, selecciona «Pedir ambas revisiones».";
}

function reviewStatus(row: Stage, offer: PlanInput, ready: boolean): Stage {
  if (row.id !== "buyerReview" && row.id !== "bidderReview") return row;
  if (row.status === "done") return row;
  if (!ready)
    return {
      ...row,
      status: "pending",
      reason:
        "Completa las tres áreas y confirma los precios para pedir las revisiones.",
    };
  return { ...row, reason: reviewReason(offer.data[row.id]) };
}

// A stored Pendiente leaves independent work available. Both reviews still
// need the same three ready areas as the button in Oferta.
export function bobPlan(offer: PlanInput, outlines: Outline[] = []) {
  const closed = offer.status === "submitted";
  const rows = stagesOf(rules, offer, outlines, closed);
  if (closed) return rows;
  const ready = preparation(offer.data, offer.issues).every(
    (area) => area.ready,
  );
  return rows.map((row) => reviewStatus(row, offer, ready));
}

const scheduleLabels = {
  publication: "Publicación",
  questionsStart: "Inicio de preguntas",
  questionsEnd: "Fin de preguntas",
  answersPublication: "Publicación de respuestas",
  closing: "Cierre de ofertas",
  opening: "Apertura de ofertas",
  award: "Adjudicación",
  siteVisit: "Visita a terreno",
} satisfies Record<keyof PublicTender["schedule"], string>;

const when = new Intl.DateTimeFormat("es-CL", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "America/Santiago",
});

const moment = (value: PublicTender["schedule"]["closing"]) => {
  const date = instant.safeParse(value);

  return date.success ? when.format(new Date(date.data)) : shownText(value);
};

// The published tender as the person reads it: the Ficha's own sections, then
// the schedule, the Requisitos and one section per Criterio.
function tenderSections(tender: PublicTender): Section[] {
  const { general, items, budget } = tender;
  const schedule = new Map(Object.entries(tender.schedule));

  return [
    ...fichaOutline({
      status: "published",
      data: { general, items, budget },
      sources: {},
      pages: {},
      confirmed: [],
    }),
    {
      id: "cronograma",
      title: "Cronograma",
      body: Object.entries(scheduleLabels)
        .flatMap(([key, label]) => {
          const value = schedule.get(key);

          return value === undefined ? [] : [`${label}: ${moment(value)}`];
        })
        .join("\n"),
      passages: [],
    },
    {
      id: "requisitos",
      title: "Requisitos",
      body: tender.requisites.map((r) => r.description).join("\n"),
      passages: [],
    },
    ...tender.criteria.items.map(
      ({ id, name, weight, formula, description }) => ({
        id: "criterion-" + id,
        title: `Criterio · ${name} · ${weight} %`,
        body: [description, shownText(formula)].filter(Boolean).join("\n"),
        passages: [],
      }),
    ),
  ];
}

// A published number can include a suffix, such as 1-A, unrelated to position.
const publishedHeading = (title: string, number: number) =>
  /^anexo\s*(?:n[º°.]?\s*)?\d/iu.test(title)
    ? title
    : `Anexo ${number} · ${title}`;

const offerSections = (offer: OfferView, annexes: Section[]): Section[] => [
  ...viabilityOf(offer.data).map(({ area, title, verdict, reason }) => ({
    id: "viability." + area,
    title: "Viabilidad · " + title,
    body: `${verdicts[verdict]}. ${reason}`,
    passages: [],
  })),
  ...annexes.map(({ id, title }) => ({
    id: "annexes." + id,
    title,
    body: "",
    passages: [],
  })),
  ...offer.tender.technicalOffer.map(({ id, title }) => {
    const value = offer.data.technical?.[id];

    return {
      id: "technical." + id,
      title,
      body: value === undefined ? "" : shownText(value),
      passages: [],
    };
  }),
  ...offer.tender.items.map(({ id, description }) => ({
    id: "economic." + id,
    title: shownText(description),
    body: "",
    passages: [],
  })),
];

const mine = "Mi oferta";

function outlinesOf(offer: OfferView, published: Outline[]): Outline[] {
  const { tender } = offer;
  // A technical and an administrative clause may share an id; the kind keeps
  // their sections apart.
  const bases = (["technical", "administrative"] as const).flatMap((kind) =>
    tender.bases[kind]
      .map(clauseSection(() => []))
      .map((section) => ({ ...section, id: kind + "." + section.id })),
  );
  const annexes = annexSections(tender.annexes, publishedHeading);
  const sections = tenderSections(tender);
  const offerOutline = offerSections(offer, annexes);
  const licitacion = "Licitación";
  const original = publishedBases(published);
  const hasAnnexes = published.some(
    ({ document }) => document.stage === "annexes",
  );

  return [
    ...filed(
      {
        id: "tender-ficha",
        title: "Ficha de la licitación",
        folder: licitacion,
        icon: "checklist",
        meta: "Publicada",
        stage: "opportunity",
        source: true,
        view: { kind: "reader", sections },
      },
      sections,
    ),
    ...(original
      ? [original]
      : filed(
          {
            id: "tender-bases",
            title: "Bases",
            folder: licitacion,
            icon: "book",
            meta: count(bases.length, "cláusula", "cláusulas"),
            stage: "bases",
            source: true,
            view: { kind: "reader", sections: bases },
          },
          bases,
        )),
    ...(hasAnnexes
      ? []
      : filed(
          {
            id: "tender-annexes",
            title: "Anexos",
            folder: licitacion,
            icon: "form",
            meta: count(annexes.length, "anexo", "anexos"),
            stage: "annexes",
            source: true,
            view: { kind: "reader", sections: annexes },
          },
          annexes,
        )),
    ...published,
    {
      document: {
        id: "offer",
        title: "Oferta",
        folder: mine,
        icon: "draft",
        meta: offer.status === "submitted" ? "Enviada" : "Borrador",
        stage: null,
        source: offer.status === "submitted",
        view: { kind: "offer" },
      },
      sections: offerOutline,
    },
  ];
}

// The tender section that holds a published datum, by its first segment.
const datumSections = new Map([
  ["general", "datos-generales"],
  ["budget", "presupuesto"],
  ["schedule", "cronograma"],
  ["requisites", "requisitos"],
]);

// Stored links Bob holds beyond the documents: each Criterio to the technical
// sections that answer it, and each Viabilidad check to the datum it quotes.
function linksOf(offer: OfferView): Graph {
  const criteria = new Set(offer.tender.criteria.items.map(({ id }) => id));
  const answers = offer.tender.technicalOffer.flatMap(
    ({ id, criterionId }): [string, string][] =>
      criteria.has(criterionId)
        ? [
            [
              "section:tender-ficha:criterion-" + criterionId,
              "section:offer:technical." + id,
            ],
          ]
        : [],
  );
  const checks = viabilityOf(offer.data).flatMap(({ area, citations }) =>
    citations.map(({ tender: { path, quote } }) => ({
      area,
      quote,
      key: "datum:" + path,
      section: datumSections.get(path.split(".")[0]),
    })),
  );

  return {
    nodes: checks.map(({ key, quote, section }): GraphNode => ({
      key,
      kind: "passage",
      label: excerpt(quote, 40),
      title: quote,
      detail: "Dato publicado de la Licitación",
      place: { document: "tender-ficha", section },
    })),
    edges: [
      ...answers,
      ...checks.flatMap(({ area, key, section }): [string, string][] => [
        ["section:offer:viability." + area, key],
        [section ? "section:tender-ficha:" + section : "doc:tender-ficha", key],
      ]),
    ],
  };
}

// The Paso of each part. The adversarial reviews gate the send (ADR 0033).
const partStages = {
  legalViability: "opportunity",
  economicViability: "opportunity",
  technicalViability: "opportunity",
  doubts: "bases",
  annexes: "annexes",
  technical: "technical",
  apu: "economic",
  economic: "economic",
  buyerReview: "buyerReview",
  bidderReview: "bidderReview",
} satisfies Record<OfferPart, string>;

const reviews = new Set<OfferPart>(["buyerReview", "bidderReview"]);

type Written = OfferView["history"][number];

function actionOf({ author, part }: Written) {
  if (author === "user") return "Editaste la Oferta";

  return reviews.has(part) ? "Revisó la Oferta" : "Actualizó la Oferta";
}

// Each stored write of a part, under its Paso. The send has its own entry.
const writtenEntries = ({ history }: OfferView): Entry[] =>
  history.map((write) => ({
    id: "offer:" + write.revision,
    at: write.at,
    who: write.author === "user" ? "Tú" : "Bob",
    stage: partStages[write.part],
    action: actionOf(write),
    detail: partTitles[write.part],
    version: write.revision,
    passages: [],
    places: [{ document: "offer" }],
  }));

function sentEntry(offer: OfferView): Entry[] {
  if (offer.submittedAt === null) return [];

  return [
    {
      id: "sent",
      at: offer.submittedAt,
      who: "Tú",
      stage: "final",
      action: "Enviaste la Oferta",
      detail: shownText(offer.tender.general.name),
      passages: [],
      places: [{ document: "offer" }],
    },
  ];
}

// Bob reads only its Oferta, the published tender inside it and the
// conversation's own Borrador. It never reads the Ficha or the technical
// review, so the buyer's private parts cannot reach it.
export function bobSide({ thread, offer }: WorkspaceInput): Side {
  const phase = offer
    ? phaseOf(offer.status, offer.issues.length === 0)
    : phaseOf(null, false);
  const closed = isClosed(phase);
  const sources = thread.messages.flatMap((message) => message.sources);
  const publications = publicationsOf(thread.files);
  const mineOnly = (id: string | null) => id === null || !publications.has(id);
  const published = publishedOutlines(publications, sources, closed);
  const uploaded = uploadedFiles(
    {
      sources: sources.filter(({ attachmentId }) => mineOnly(attachmentId)),
      texts: new Map(),
      files: thread.files.filter(({ originalId }) => mineOnly(originalId)),
    },
    { folder: mine, stage: null },
  );
  const replies = citedReplies(
    "Bob",
    thread.messages,
    pagePlace([...published, ...uploaded]),
  );
  const own = draftEntry("Bob", thread.artifact);

  if (!offer)
    return {
      phase,
      name: undefined,
      entity: "",
      closing: null,
      stages: stagesOf(rules, null, [], false),
      outlines: [
        ...published,
        ...uploaded,
        ...draftOutline(thread.artifact, mine, false),
      ],
      entries: [...replies, ...own],
      links: { nodes: [], edges: [] },
    };

  const outlines = [
    ...outlinesOf(offer, published),
    ...uploaded,
    ...draftOutline(thread.artifact, mine, closed),
  ];
  const closing = instant.safeParse(offer.tender.schedule.closing);
  return {
    phase,
    name: offer.tender.general.name,
    entity: offer.tender.general.buyer.name,
    closing: closing.success ? closing.data : null,
    stages: bobPlan(offer, outlines),
    outlines,
    entries: [
      ...replies,
      ...own,
      ...writtenEntries(offer),
      ...sentEntry(offer),
    ],
    links: linksOf(offer),
  };
}
