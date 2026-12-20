import type { Ficha, Message, Source } from "../shared/contracts";
import type { TechnicalView } from "../server/technical-store";
import { isPending } from "../tenders/costing";
import {
  annexSections,
  attachmentDocument,
  citedReplies,
  clauseSection,
  count,
  draftEntry,
  draftOutline,
  filed,
  pagePlace,
  passageOf,
  uploadedFiles,
  type Clause,
  type Outline,
} from "./common";
import { fichaOutline, previousRows } from "./ficha";
import type { Entry } from "./model";
import { isClosed, phaseOf, reviewReady } from "./phase";
import { buyerPlan } from "./intake";
import { stagesOf, type Rule } from "./stages";
import type { Side, WorkspaceInput } from "./workspace";

type Kai = { ficha: Ficha; technical: TechnicalView | null };

const clausesOf = (ficha: Ficha, kind: "technical" | "administrative") =>
  ficha.amountReview?.bases?.[kind] ?? [];

function pendingClauses(clauses: Clause[], where: string) {
  const open = clauses.filter((clause) => isPending(clause.text)).length;

  return open > 0 ? `Cláusulas pendientes en ${where}: ${open}.` : null;
}

function openProposals(technical: TechnicalView | null) {
  const open =
    technical?.clauses.filter((clause) => clause.pending !== null).length ?? 0;

  return open > 0 ? `Propuestas de KAI sin decidir: ${open}.` : null;
}

// The guided review waits for the interview's answers, then for a decision on
// each observation that proposes a change.
function guidedReview({ review }: Ficha) {
  if (!review) return null;

  const answers = review.interview.pending.length;
  const open = review.blocks
    .flatMap((block) => block.notes)
    .filter((note) => note.proposal !== undefined && !note.status).length;

  if (answers > 0) return `Respuestas pendientes en la entrevista: ${answers}.`;

  return open > 0 ? `Observaciones sin decidir: ${open}.` : null;
}

function missingGeneral({ data }: Ficha) {
  return data.previousTender && !data.general
    ? "Abastecimiento debe completar los datos generales que faltan en la Ficha."
    : null;
}

const finalReview = ({ status, amountReview }: Ficha) =>
  status === "draft" && reviewReady(amountReview)
    ? "Monto confirmado y sin bloqueos: falta tu revisión."
    : null;

const rules: Rule<Kai>[] = [
  {
    id: "opportunity",
    name: "Analizar la oportunidad",
    short: "Oportunidad",
    steps: { document: "previous" },
    done: ({ ficha }) => ficha.data.previousTender !== undefined,
    waiting: () => null,
  },
  {
    id: "bases",
    name: "Revisar bases",
    short: "Bases",
    steps: { document: "administrative" },
    done: ({ ficha }) => clausesOf(ficha, "administrative").length > 0,
    waiting: ({ ficha }) =>
      pendingClauses(
        clausesOf(ficha, "administrative"),
        "las Bases administrativas",
      ),
  },
  {
    id: "antecedents",
    name: "Validar antecedentes",
    short: "Antecedentes",
    steps: { document: "ficha" },
    done: ({ ficha }) => ficha.data.general !== undefined,
    waiting: ({ ficha }) => guidedReview(ficha) ?? missingGeneral(ficha),
  },
  {
    id: "technical",
    name: "Bases técnicas",
    short: "Bases técnicas",
    steps: { document: "technical" },
    done: ({ ficha }) => clausesOf(ficha, "technical").length > 0,
    waiting: ({ ficha, technical }) =>
      openProposals(technical) ??
      pendingClauses(clausesOf(ficha, "technical"), "las Bases técnicas"),
  },
  {
    id: "annexes",
    name: "Preparar anexos",
    short: "Anexos",
    steps: { document: "annexes" },
    done: ({ ficha }) => (ficha.amountReview?.annexes?.length ?? 0) > 0,
    waiting: () => null,
  },
  {
    id: "final",
    name: "Revisión final",
    short: "Revisión",
    steps: null,
    done: ({ ficha }) => ficha.status === "published",
    waiting: ({ ficha }) => finalReview(ficha),
  },
];

const antecedents = "Antecedentes";
const documents = "Documentos de licitación";

function previous(ficha: Ficha): Outline[] {
  const tender = ficha.data.previousTender;

  if (!tender) return [];

  const sections = previousRows(ficha);

  return [
    {
      document: {
        id: "previous",
        title: "Licitación anterior",
        folder: antecedents,
        icon: "scroll",
        meta: tender.code,
        stage: "opportunity",
        source: true,
        view: { kind: "reader", sections },
      },
      sections,
    },
  ];
}

function pageHeading(text: string) {
  if (/^(?:A\.\s*)?BASES ADMINISTRATIVAS\b/iu.test(text))
    return "Bases administrativas";
  if (/^(?:B\.\s*)?BASES T[ÉE]CNICAS\b/iu.test(text)) return "Bases técnicas";
  const match = /^ANEXO\s+N[°º.]\s*(\d+(?:[-–][A-Z])?)(?=\s|$|[.:“"])/iu.exec(
    text,
  );
  if (match) return "Anexo " + match[1].toUpperCase().replace("–", "-");
}

type ReviewBlock = NonNullable<Ficha["review"]>["blocks"][number];

const archiveHeader =
  /^EDA \/ [^\n]+ANTECEDENTE HISTÓRICO\n[^\n]+Página \d+ del original\n[^\n]+\.pdf\n/iu;

function headingAt(lines: ReviewBlock[], page: number) {
  const start = lines
    .slice(0, 5)
    .map((line) => line.source.quote)
    .join("\n")
    .replace(archiveHeader, "");
  const number = page + "\n";
  const heading = pageHeading(
    start.startsWith(number) ? start.slice(number.length) : start,
  );
  if (heading || lines.length !== 1) return heading;
  return pageHeading(lines[0].current);
}

function fileOutlines(own: ReviewBlock[], name: string): Outline[] {
  const { attachmentId } = own[0].source;
  const pages = Map.groupBy(own, (block) => block.source.page);
  const starts: { index: number; title: string }[] = [];
  const sections: Outline["sections"] = [];
  let previousTitle;
  for (const [page, lines] of pages) {
    const title = headingAt(lines, page);
    if (title && previousTitle !== title) {
      starts.push({ index: sections.length, title });
      previousTitle = title;
    }
    sections.push({
      id: "page-" + page,
      title: "Página " + page,
      body: lines.map((line) => line.current).join("\n"),
      passages: [],
    });
  }
  const outline = (
    title: string,
    group: Outline["sections"],
    suffix: string,
  ): Outline => ({
    document: {
      id: "recovered:" + attachmentId + suffix,
      title,
      folder: antecedents,
      icon: "draft",
      meta: count(group.length, "página", "páginas"),
      stage: null,
      source: false,
      view: { kind: "recovered", attachmentId, sections: group },
    },
    sections: group,
  });
  const file = outline(name, sections, "");
  if (starts.length < 2) return [file];
  return [
    file,
    ...starts.map(({ index, title }, i) =>
      outline(
        title,
        sections.slice(index, starts[i + 1]?.index),
        ":" + sections[index].id,
      ),
    ),
  ];
}

const shownPdfs = (uploaded: Outline[]) =>
  new Set(
    uploaded.flatMap(({ document: { id, view } }) =>
      view.kind === "original" && view.original ? [id] : [],
    ),
  );

const distinctEditorName = (
  { attachmentId, name }: ReviewBlock["source"],
  pdfs: Set<string>,
) => (pdfs.has(attachmentDocument(attachmentId)) ? "Editar " + name : name);

function recovered({ status, review }: Ficha, pdfs: Set<string>): Outline[] {
  if (status !== "draft" || !review) return [];
  const files = Map.groupBy(
    review.blocks,
    (block) => block.source.attachmentId,
  );
  return [...files.values()].flatMap((own) =>
    fileOutlines(own, distinctEditorName(own[0].source, pdfs)),
  );
}

// A clause cites the Licitación anterior only through a stored Cita whose
// attachment the conversation names.
const citedBy = (names: Map<string, string>) => (clause: Clause) => {
  if (clause.origin.kind !== "previous-tender" || !clause.origin.citation)
    return [];

  const citation = clause.origin.citation;
  const name = names.get(citation.attachmentId);

  return name === undefined ? [] : [passageOf({ ...citation, name })];
};

function tenderDocuments(
  ficha: Ficha,
  names: Map<string, string>,
  closed: boolean,
): Outline[] {
  const cited = clauseSection(citedBy(names));
  const technical = clausesOf(ficha, "technical").map(cited);
  const administrative = clausesOf(ficha, "administrative").map(cited);
  const annexes = annexSections(ficha.amountReview?.annexes ?? []);
  const outline = fichaOutline(ficha);

  return [
    {
      document: {
        id: "ficha",
        title: "Ficha",
        folder: documents,
        icon: "checklist",
        meta: count(outline.length, "sección", "secciones"),
        stage: "antecedents",
        source: closed,
        view: { kind: "ficha" },
      },
      sections: outline,
    },
    ...filed(
      {
        id: "technical",
        title: "Bases técnicas",
        folder: documents,
        icon: "draft",
        meta: count(technical.length, "cláusula", "cláusulas"),
        stage: "technical",
        source: closed,
        view: { kind: "technical", sections: technical },
      },
      technical,
    ),
    ...filed(
      {
        id: "administrative",
        title: "Bases administrativas",
        folder: documents,
        icon: "book",
        meta: count(administrative.length, "cláusula", "cláusulas"),
        stage: "bases",
        source: true,
        view: { kind: "reader", sections: administrative },
      },
      administrative,
    ),
    ...filed(
      {
        id: "annexes",
        title: "Anexos",
        folder: documents,
        icon: "form",
        meta: count(annexes.length, "anexo", "anexos"),
        stage: "annexes",
        source: true,
        view: { kind: "reader", sections: annexes },
      },
      annexes,
    ),
  ];
}

const actions = {
  propose: "Propuso un cambio",
  edit: "Editaste la cláusula",
  accept: "Aceptaste la propuesta",
  reject: "Rechazaste la propuesta",
} as const;

// The Ficha keeps every change, published or not. A change to a clause the
// Bases no longer hold has no place to open and stays out.
function clauseHistory(ficha: Ficha): Entry[] {
  const titles = new Map(
    clausesOf(ficha, "technical").map(({ id, title }) => [id, title]),
  );

  return (ficha.technicalChanges ?? []).flatMap((row) => {
    const title = titles.get(row.clauseId);

    if (title === undefined) return [];

    const entry: Entry = {
      id: `technical:${row.clauseId}:${row.revision}`,
      at: row.createdAt,
      who: row.writer === "user" ? "Tú" : "KAI",
      stage: "technical",
      action: actions[row.action],
      detail: title,
      version: row.revision,
      passages: [],
      places: [{ document: "technical", section: row.clauseId }],
    };

    if (row.action !== "edit" && row.proposal !== null)
      entry.change = { before: row.previous, after: row.proposal };

    return [entry];
  });
}

// The Ficha says the amount is confirmed, not who confirmed it nor when.
function amountEntry({ amountReview }: Ficha): Entry[] {
  if (!amountReview?.confirmed || amountReview.amount === null) return [];

  return [
    {
      id: "amount",
      at: null,
      who: "Tú",
      stage: "final",
      action: "Confirmaste el monto",
      detail: `$${amountReview.amount.toLocaleString("es-CL")} CLP`,
      passages: [],
      places: [{ document: "ficha", section: "presupuesto" }],
    },
  ];
}

const sourcesOf = (ficha: Ficha | null, messages: Message[]) => [
  ...Object.values(ficha?.sources ?? {}),
  ...messages.flatMap((message) => message.sources),
];

const pagesOf = (ficha: Ficha | null) =>
  new Map(Object.entries(ficha?.pages ?? {}));

const phaseOfFicha = (ficha: Ficha | null) =>
  phaseOf(ficha?.status ?? null, reviewReady(ficha?.amountReview));

// What a stored Licitación adds: its documents, its buyer, the changes to
// its technical clauses and the amount.
function ofTender(
  ficha: Ficha,
  sources: Source[],
  closed: boolean,
  uploaded: Outline[],
) {
  const names = new Map(
    sources.map((source) => [source.attachmentId, source.name]),
  );

  return {
    outlines: [
      ...previous(ficha),
      ...recovered(ficha, shownPdfs(uploaded)),
      ...tenderDocuments(ficha, names, closed),
    ],
    entries: [...clauseHistory(ficha), ...amountEntry(ficha)],
    name: ficha.data.general?.name,
    entity: ficha.data.general?.buyer.name ?? "",
  };
}

const noTender = { outlines: [], entries: [], name: undefined, entity: "" };

// KAI reads the Ficha, the technical review and the Borrador. It never reads
// an Oferta, so the supplier's Viabilidad, APU and Dudas cannot reach it.
export function kaiSide({ thread, technical }: WorkspaceInput): Side {
  const ficha = thread.tender;
  const phase = phaseOfFicha(ficha);
  const closed = isClosed(phase);
  const sources = sourcesOf(ficha, thread.messages);
  const uploaded = uploadedFiles(
    { sources, texts: pagesOf(ficha), files: thread.files },
    { folder: antecedents, stage: "antecedents" },
  );
  const tender = ficha ? ofTender(ficha, sources, closed, uploaded) : noTender;
  const outlines = [
    ...uploaded,
    ...tender.outlines,
    ...draftOutline(thread.artifact, documents, closed),
  ];

  return {
    phase,
    name: tender.name,
    entity: tender.entity,
    // The Ficha does not carry the schedule yet.
    closing: null,
    stages: buyerPlan(
      thread,
      stagesOf(rules, ficha && { ficha, technical }, outlines, closed),
    ),
    outlines,
    entries: [
      ...citedReplies("KAI", thread.messages, pagePlace(uploaded)),
      ...draftEntry("KAI", thread.artifact),
      ...tender.entries,
    ],
    links: { nodes: [], edges: [] },
  };
}
