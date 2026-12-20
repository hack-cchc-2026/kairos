import { describe, expect, it } from "vitest";
import { DEMO_PUBLISHED_AT, demoTender } from "../src/tenders/demo";
import {
  draftBases,
  draftingInput,
  unfedCriteria,
  type Draft,
  type DraftingInput,
} from "../src/tenders/drafting";
import { applyOfferWrite, submitIssues } from "../src/offers/rules";
import { type OfferDocument } from "../src/offers/schema";
import { priced, structures } from "./complete-offer";
import {
  applyTenderWrite,
  checkPublish,
  publicTender,
  publishIssues,
  Rejected,
} from "../src/tenders/rules";
import {
  tenderParts,
  tenderWrite,
  type AnnexField,
  type PlaceRef,
  type PublicTender,
  type ScalarField,
  type TenderDocument,
  type TenderWrite,
} from "../src/tenders/schema";

const now = new Date(DEMO_PUBLISHED_AT);

const cite = (page: number, quote: string) => ({
  attachmentId: "bases-2345-96-LR26",
  page,
  quote,
});

const subcontracting = {
  id: "ba-2",
  subject: "subcontracting",
  title: "Subcontratación",
  text: "El adjudicado puede subcontratar hasta el 30% del servicio.",
  citation: cite(11, "puede subcontratar hasta el 30%"),
} as const;

const disposal = {
  id: "bt-6",
  subject: "waste-disposal",
  title: "Disposición final de residuos",
  text: "Los residuos se trasladan a un sitio de disposición final autorizado y cada viaje se respalda con su comprobante.",
  citation: cite(6, "cada viaje se respalda con su comprobante"),
} as const;

const proposal = { economic: 60, experience: 25, technical: 15 };

const demoRubric = [
  {
    factor: "Maquinaria",
    points: 40,
    evidence: "la maquinaria propia destinada al servicio",
    source: { kind: "annex-field", id: "maquinaria" },
    award: {
      kind: "thresholds",
      thresholds: [
        { points: 20, when: "declara uno o dos equipos propios" },
        { points: 40, when: "declara tres o más equipos propios" },
      ],
    },
  },
  {
    factor: "Metodología",
    points: 30,
    evidence: "la secuencia de faenas y los recursos de cada Partida",
    source: { kind: "technical-section", id: "metodologia" },
    award: { kind: "binary" },
  },
  {
    factor: "Seguridad",
    points: 30,
    evidence: "las medidas de control de cada riesgo de las faenas",
    source: { kind: "technical-section", id: "seguridad" },
    award: { kind: "binary" },
  },
];

const quebradas: DraftingInput = draftingInput.parse({
  weights: proposal,
  rubric: demoRubric,
  requirement: {
    ...demoTender.requirement,
    clauses: [
      {
        subject: "subcontracting",
        title: "Subcontratación",
        text: "El adjudicado no puede subcontratar el servicio.",
      },
      {
        subject: "work-plan",
        title: "Frecuencia de limpieza",
        text: "Cada quebrada se limpia una vez al mes y después de cada lluvia.",
      },
    ],
  },
  items: demoTender.items,
  previous: {
    clauses: [
      {
        id: "bt-1",
        subject: "scope",
        title: "Objeto",
        text: "Limpieza de quebradas y canales de regadío de la comuna.",
        citation: cite(3, "quebradas y canales de regadío"),
      },
      {
        id: "bt-4",
        subject: "work-plan",
        title: "Frecuencia",
        text: "Cada quebrada se limpia cada dos meses.",
        citation: cite(5, "cada dos meses"),
      },
      disposal,
      subcontracting,
      {
        id: "ba-7",
        subject: "other-administrative",
        title: "Pacto de integridad",
        text: "El oferente acepta el pacto de integridad de las bases.",
        citation: cite(15, "pacto de integridad"),
      },
    ],
    annexes: [
      {
        id: "anexo-1",
        kind: "bidder",
        title: "Identificación",
        fields: [
          {
            id: "rut",
            label: "RUT de la empresa",
            type: "text",
            required: true,
          },
          {
            id: "giro",
            label: "Giro comercial",
            type: "text",
            required: false,
            criterionId: "c-antiguo",
          },
        ],
        citation: cite(20, "Anexo N° 1"),
      },
      {
        id: "anexo-4",
        kind: "economic",
        title: "Oferta económica",
        fields: [
          {
            id: "precio-limpieza",
            label: "Precio de la limpieza",
            type: "money",
            required: true,
          },
        ],
        citation: cite(23, "Anexo N° 4"),
      },
      {
        id: "anexo-6",
        kind: "other",
        title: "Certificado de visita a terreno",
        fields: [
          {
            id: "fecha-visita",
            label: "Fecha de la visita",
            type: "date",
            required: true,
            criterionId: "c-antiguo",
          },
        ],
        citation: cite(25, "Anexo N° 6"),
      },
    ],
  },
});

const draft = draftBases(quebradas);
const { technical, administrative } = draft.parts.bases;
const all = [...technical, ...administrative];
const withText = (text: string) => all.filter((clause) => clause.text === text);

describe("drafting the Bases of the quebradas recompra", () => {
  it("drafts Bases that the tender schema accepts", () => {
    expect(tenderParts.bases.safeParse(draft.parts.bases).success).toBe(true);
  });

  it("writes the scope from the Requerimiento's objective, scope and exclusions", () => {
    const [scope] = technical;

    expect(scope).toMatchObject({
      title: "Objeto y alcance del servicio",
      origin: { kind: "requirement" },
    });
    expect(scope.text).toContain(demoTender.requirement.objective);
    expect(scope.text).toContain(demoTender.requirement.scope);
    expect(scope.text).toContain(
      "Obras de canalización o encauzamiento; Mantención de áreas verdes urbanas",
    );
  });

  it("points every Partida to the listing of Partidas in one technical clause from the Requerimiento", () => {
    expect(technical.filter((clause) => clause.title === "Partidas")).toEqual([
      {
        id: "t2",
        title: "Partidas",
        text: "Cada Partida se ejecuta según la descripción y las especificaciones, y se mide en la unidad, indicadas para ella en el listado de Partidas de esta Licitación.",
        origin: { kind: "requirement" },
        refersTo: "items",
      },
    ]);
  });

  it("publishes no unit, description or specification of a Partida, so an edit of the Partidas leaves no second value in the Bases", () => {
    const listed: DraftingInput["items"] = demoTender.items.map((item) => ({
      ...item,
      unit: "unidad-" + item.id,
      specifications: "Especificación de " + item.id + ".",
    }));
    const [first, ...rest] = listed;
    const edited = {
      ...first,
      unit: "unidad-editada",
      description: "Roce de taludes",
      specifications: "Especificación editada.",
    };
    const tender = written(draftBases({ ...quebradas, items: listed }));
    const data = applyTenderWrite({ status: "draft", data: tender }, "user", {
      part: "items",
      value: [edited, ...rest],
    });
    const { bases } = publicTender(data);
    const words = [...bases.technical, ...bases.administrative]
      .flatMap((clause) => [
        clause.title,
        typeof clause.text === "string" ? clause.text : "",
      ])
      .join("\n");

    expect(
      [...listed, edited]
        .flatMap((item) => [item.unit, item.description, item.specifications])
        .filter((value) => typeof value === "string" && words.includes(value)),
    ).toEqual([]);
  });

  it("leaves out exclusions the Requerimiento does not list", () => {
    const [scope] = draftBases({
      ...quebradas,
      requirement: { ...quebradas.requirement, exclusions: [] },
    }).parts.bases.technical;

    expect(scope.text).toBe(
      demoTender.requirement.objective + " " + demoTender.requirement.scope,
    );
  });

  it("splits a Requerimiento longer than a clause into clauses the tender accepts, losing no word", () => {
    const longest = (word: string) =>
      (word + " ").repeat(20000 / (word.length + 1)).trim();
    const requirement = {
      ...quebradas.requirement,
      objective: longest("objetivo"),
      scope: longest("alcance"),
      exclusions: [longest("exclusion")],
    };
    const { bases } = draftBases({ ...quebradas, requirement }).parts;
    const scope = bases.technical.filter(
      (clause) => clause.title === "Objeto y alcance del servicio",
    );

    expect(tenderParts.bases.safeParse(bases).error?.issues ?? []).toEqual([]);
    expect(scope.length).toBeGreaterThan(2);
    expect(scope.every((clause) => clause.origin.kind === "requirement")).toBe(
      true,
    );
    expect(scope.map((clause) => clause.text).join(" ")).toBe(
      [
        requirement.objective,
        requirement.scope,
        "Quedan fuera del servicio: " + requirement.exclusions[0] + ".",
      ].join(" "),
    );
  });

  const scopeOf = (requirement: Partial<DraftingInput["requirement"]>) => {
    const { bases } = draftBases({
      ...quebradas,
      requirement: { ...quebradas.requirement, ...requirement },
    }).parts;

    return {
      bases,
      scope: bases.technical.flatMap((clause) =>
        clause.title === "Objeto y alcance del servicio" ? [clause.text] : [],
      ),
    };
  };

  it("splits a scope longer than a clause, even with no space to split at", () => {
    const { bases, scope } = scopeOf({
      objective: "m".repeat(20000),
      scope: "detalle ".repeat(2500).trim(),
    });

    expect(tenderParts.bases.safeParse(bases).error?.issues ?? []).toEqual([]);
    expect(scope.length).toBeGreaterThan(1);
  });

  it("keeps the closing punctuation with the word it ends when a split falls inside that word", () => {
    const { scope } = scopeOf({
      objective: "Retirar residuos.",
      scope: "Limpiar cauces.",
      exclusions: ["m".repeat(20000)],
    });

    expect(scope).toEqual([
      "Retirar residuos. Limpiar cauces. Quedan fuera del servicio:",
      "m".repeat(19999),
      "m.",
    ]);
  });

  it("drafts a scope made of punctuation alone, cutting it at the clause limit", () => {
    const marks = "!".repeat(20000);
    const { bases, scope } = scopeOf({
      objective: marks,
      scope: marks,
      exclusions: [],
    });

    expect(tenderParts.bases.safeParse(bases).error?.issues ?? []).toEqual([]);
    expect(scope.join("").replaceAll(" ", "")).toBe(marks + marks);
    expect(scope.length).toBeLessThanOrEqual(4);
  });

  it("keeps a period with its word when the scope after it is punctuation alone", () => {
    const marks = "!".repeat(20000);
    const scope = draftBases({
      ...quebradas,
      requirement: {
        ...quebradas.requirement,
        objective: "Retirar residuos.",
        scope: marks,
        exclusions: [],
      },
    }).parts.bases.technical.flatMap((clause) =>
      clause.title === "Objeto y alcance del servicio" &&
      typeof clause.text === "string"
        ? [clause.text]
        : [],
    );

    expect(scope.filter((words) => words.startsWith("."))).toEqual([]);
    expect(scope.join("").replaceAll(" ", "")).toBe("Retirarresiduos." + marks);
  });

  it("keeps the Requerimiento when the previous tender contradicts it on a subject", () => {
    expect(
      withText("El adjudicado no puede subcontratar el servicio."),
    ).toMatchObject([{ origin: { kind: "requirement" } }]);
    expect(withText(subcontracting.text)).toEqual([]);
    expect(withText("Cada quebrada se limpia cada dos meses.")).toEqual([]);
  });

  it("reports each previous clause it set aside, with its citation and what won", () => {
    expect(draft.conflicts).toEqual([
      {
        clauseId: "bt-1",
        subject: "scope",
        citation: cite(3, "quebradas y canales de regadío"),
        winner: "requirement",
      },
      {
        clauseId: "bt-4",
        subject: "work-plan",
        citation: cite(5, "cada dos meses"),
        winner: "requirement",
      },
      {
        clauseId: "ba-2",
        subject: "subcontracting",
        citation: subcontracting.citation,
        winner: "requirement",
      },
    ]);
  });

  it("carries a previous clause on a subject the Requerimiento leaves open, citing its page", () => {
    expect(withText(disposal.text)).toEqual([
      {
        id: expect.stringMatching(/^t\d+$/),
        title: disposal.title,
        text: disposal.text,
        origin: { kind: "previous-tender", citation: disposal.citation },
      },
    ]);
  });

  it("orders clauses by subject and numbers each list", () => {
    expect(technical.map((clause) => clause.title)).toEqual([
      "Objeto y alcance del servicio",
      "Partidas",
      "Frecuencia de limpieza",
      "Disposición final de residuos",
    ]);
    expect(administrative.map((clause) => clause.title)).toEqual([
      "Subcontratación",
      "Garantía de seriedad de la oferta",
      "Garantía de fiel cumplimiento",
      "Multas",
      "Evaluación de las ofertas",
      "Pacto de integridad",
    ]);
    expect(administrative.map((clause) => clause.id)).toEqual(
      administrative.map((_, index) => "a" + (index + 1)),
    );
    expect(technical.map((clause) => clause.id)).toEqual(
      technical.map((_, index) => "t" + (index + 1)),
    );
  });

  it("keeps the clauses of an open subject from every source, Requerimiento first", () => {
    const integrity = {
      subject: "other-administrative",
      title: "Confidencialidad",
      text: "El adjudicado guarda reserva de la información municipal.",
    } as const;
    const input = {
      ...quebradas,
      requirement: { ...quebradas.requirement, clauses: [integrity] },
    };

    const titles = draftBases(input).parts.bases.administrative.map(
      (clause) => clause.title,
    );

    expect(titles[0]).toBe("Subcontratación");
    expect(titles.slice(-2)).toEqual([
      "Confidencialidad",
      "Pacto de integridad",
    ]);
  });
});

type PreviousClause = DraftingInput["previous"]["clauses"][number];

const withPrevious = (...clauses: PreviousClause[]): DraftingInput => ({
  ...quebradas,
  previous: {
    ...quebradas.previous,
    clauses: [...quebradas.previous.clauses, ...clauses],
  },
});

const schedule: PreviousClause = {
  id: "ba-1",
  subject: "schedule",
  title: "Plazos",
  text: "Los plazos de la licitación se rigen por el artículo 25 del D.S. N° 250.",
  citation: cite(9, "artículo 25 del D.S. N° 250"),
};

const termination: PreviousClause = {
  id: "ba-8",
  subject: "termination",
  title: "Término anticipado",
  text: "La Municipalidad puede poner término anticipado al contrato en los casos del artículo 77 del Decreto 250.",
  citation: cite(14, "artículo 77 del Decreto 250"),
};

describe("a previous clause that cites the repealed regulation", () => {
  const carried = (input: DraftingInput, title: string) =>
    draftBases(input).parts.bases.administrative.find(
      (clause) => clause.title === title,
    );

  it("becomes a Pendiente for the legal role that quotes its old wording, so the old terms never publish", () => {
    const days: PreviousClause = {
      ...schedule,
      subject: "other-administrative",
      title: "Consultas",
      text: "Las consultas se responden en un plazo de 5 días, según el Decreto N.º 250.",
    };
    const { bases } = draftBases(withPrevious(days)).parts;
    const index = bases.administrative.findIndex(
      (clause) => clause.title === "Consultas",
    );

    expect(bases.administrative.at(index)?.text).toEqual({
      pending: {
        role: "legal",
        reason: expect.stringMatching(
          /artículo del reglamento vigente que la reemplace.*«Las consultas se responden en un plazo de 5 días, según el Decreto N\.º 250\.»/,
        ),
      },
    });
    expect(publishIssues({ ...demoTender, bases }, now)).toContainEqual({
      path: `bases.administrative.${index}.text`,
      message: "Dato pendiente: legal.",
    });
  });

  it("reads the title too, so a citation of the repealed regulation there sends the clause, title included, to the legal role", () => {
    const titled: PreviousClause = {
      id: "ba-13",
      subject: "other-administrative",
      title: "Plazos del D.S. N° 250",
      text: "Las consultas se responden en un plazo de 5 días.",
      citation: cite(9, "Plazos del D.S. N° 250"),
    };

    expect(carried(withPrevious(titled), titled.title)).toMatchObject({
      text: {
        pending: {
          role: "legal",
          reason: expect.stringMatching(
            /con su título.*«Las consultas se responden en un plazo de 5 días\.»/,
          ),
        },
      },
      origin: {
        repealed: {
          cited: "D.S. N° 250",
          article: { pending: { role: "legal", reason: expect.any(String) } },
        },
      },
    });
  });

  it("sends a Requerimiento clause that cites the repealed regulation to the legal role, quoting it", () => {
    const stated = {
      subject: "termination",
      title: "Término anticipado",
      text: "Se aplica el artículo 77 del Decreto 250.",
    } as const;
    const { bases } = draftBases({
      ...quebradas,
      requirement: {
        ...quebradas.requirement,
        clauses: [...quebradas.requirement.clauses, stated],
      },
    }).parts;

    expect(
      bases.administrative.find((clause) => clause.title === stated.title),
    ).toEqual({
      id: expect.any(String),
      title: stated.title,
      text: {
        pending: {
          role: "legal",
          reason: expect.stringContaining("«" + stated.text + "»"),
        },
      },
      origin: { kind: "requirement" },
    });
  });

  it("sends a scope that cites the repealed regulation to the legal role", () => {
    const { bases } = draftBases({
      ...quebradas,
      requirement: {
        ...quebradas.requirement,
        objective: "Limpiar las quebradas según el D.S. N° 250.",
      },
    }).parts;

    expect(
      bases.technical
        .filter((clause) => clause.title === "Objeto y alcance del servicio")
        .map((clause) => clause.text),
    ).toEqual([{ pending: { role: "legal", reason: expect.any(String) } }]);
  });

  it("marks the origin with the current article for its subject, also when the clause refers to the structured data", () => {
    expect(carried(withPrevious(schedule), "Cronograma")).toMatchObject({
      origin: {
        kind: "previous-tender",
        citation: schedule.citation,
        repealed: {
          cited: "D.S. N° 250",
          article: "Reglamento de la Ley N° 19.886, art. 46",
        },
      },
    });
  });

  it.each(["D.S. N° 250", "D.S. N.º 250"])(
    "recognizes the citation spelled «%s»",
    (cited) => {
      const spelled = {
        ...schedule,
        text: "Los plazos se rigen por el artículo 25 del " + cited + ".",
      };

      expect(
        carried(withPrevious(spelled), "Cronograma")?.origin,
      ).toMatchObject({
        repealed: {
          cited,
          article: "Reglamento de la Ley N° 19.886, art. 46",
        },
      });
    },
  );

  it("leaves the replacement to the legal role when no article is known for its subject", () => {
    expect(
      carried(withPrevious(termination), "Término anticipado")?.origin,
    ).toEqual({
      kind: "previous-tender",
      citation: termination.citation,
      repealed: {
        cited: "Decreto 250",
        article: {
          pending: {
            role: "legal",
            reason:
              "La cláusula cita el Decreto N° 250, derogado, y la tabla sustituta no tiene el artículo vigente para su materia. Indicar el artículo del reglamento vigente que la reemplaza.",
          },
        },
      },
    });
  });

  it("keeps a citation of any valid length in the mark, outside the legal role's reason", () => {
    const cited = "Decreto" + " ".repeat(500) + "250";
    const spaced = { ...termination, text: "Según el " + cited + "." };
    const { bases } = draftBases(withPrevious(spaced)).parts;

    expect(
      bases.administrative.find(
        (clause) => clause.title === "Término anticipado",
      )?.origin,
    ).toMatchObject({ repealed: { cited } });
    expect(() =>
      applyTenderWrite({ status: "draft", data: demoTender }, "bases-writer", {
        part: "bases",
        value: bases,
      }),
    ).not.toThrow();
  });

  it("keeps the tender from publishing until the legal role names the article", () => {
    const { bases } = draftBases(withPrevious(termination)).parts;
    const index = bases.administrative.findIndex(
      (clause) => clause.title === "Término anticipado",
    );

    expect(
      publishIssues({ ...demoTender, bases }, now).map((issue) => issue.path),
    ).toContain(`bases.administrative.${index}.origin.repealed.article`);
  });
});

describe("drafting the evaluation and the Anexos", () => {
  const { criteria, annexes, technicalOffer } = draft.parts;
  const annex = (title: string) =>
    annexes.find((entry) => entry.title === title);

  it("drafts the Criterios from the demo's proposed weights, with a formula each and a tie-break rule", () => {
    expect(tenderParts.criteria.safeParse(criteria).success).toBe(true);
    expect(criteria.items.map(({ name, weight }) => [name, weight])).toEqual([
      ["Oferta económica", 60],
      ["Experiencia", 25],
      ["Propuesta técnica", 15],
    ]);
    expect(criteria.items.map((item) => item.formula)).toEqual([
      expect.any(String),
      expect.any(String),
      expect.any(String),
    ]);
    expect(publishIssues({ ...demoTender, criteria }, now)).toEqual([]);
  });

  it("breaks ties by the Criterios from heaviest to lightest, then by arrival, naming no Criterio", () => {
    expect(criteria.tieBreak).toBe(
      "En caso de empate, se adjudica a la oferta con mayor puntaje en el Criterio de mayor ponderador y, si persiste, en cada Criterio siguiente de mayor a menor ponderador, primero el que aparece antes en la lista cuando dos tienen el mismo; si persiste, a la oferta ingresada primero en el portal.",
    );
  });

  it("builds the Anexos as forms for the bidder, experience, machinery and declarations", () => {
    expect(tenderParts.annexes.safeParse(annexes).success).toBe(true);
    expect(annexes.map((entry) => entry.title)).toEqual([
      "Identificación del oferente",
      "Experiencia del oferente",
      "Maquinaria y equipos",
      "Declaraciones juradas",
      "Certificado de visita a terreno",
    ]);
    expect(annexes.map((entry) => entry.id)).toEqual([
      "anexo-1",
      "anexo-2",
      "anexo-3",
      "anexo-4",
      "anexo-5",
    ]);
  });

  it("asks no price in the Anexos, since the economic offer holds the one unit price per Partida", () => {
    expect(
      annexes.flatMap((entry) =>
        entry.fields.filter((field) => field.type === "money"),
      ),
    ).toEqual([]);
  });

  it("scores the total of the economic offer and defines the score when it is zero", () => {
    expect(
      criteria.items.find((item) => item.id === "c-economic")?.formula,
    ).toBe(
      "(menor monto total ofertado / monto total de la oferta) × 100. El monto total de una oferta es la suma, en cada Partida, del precio unitario neto de su oferta económica por la cantidad publicada. Si el menor monto total es cero, las ofertas de monto total cero obtienen 100 puntos y las demás, 0.",
    );
  });

  it("scores experience against the most experienced bidder and gives 0 when no bidder has any", () => {
    expect(
      criteria.items.find((item) => item.id === "c-experience")?.formula,
    ).toBe(
      "(servicios similares acreditados / máximo acreditado entre los oferentes) × 100. Si ningún oferente acredita servicios similares, todos obtienen 0 puntos.",
    );
  });

  it("drafts Anexos the tender accepts for a Partida with the longest id", () => {
    const [first, ...rest] = demoTender.items;
    const { annexes: drafted } = draftBases({
      ...quebradas,
      items: [{ ...first, id: "p".repeat(64) }, ...rest],
    }).parts;

    expect(() =>
      applyTenderWrite({ status: "draft", data: demoTender }, "bases-writer", {
        part: "annexes",
        value: drafted,
      }),
    ).not.toThrow();
  });

  it("feeds every Criterio from an Anexo field or the economic offer", () => {
    expect(unfedCriteria(criteria, { annexes, technicalOffer })).toEqual([]);
  });

  const unlinked = annexes.map((entry) => ({
    ...entry,
    fields: entry.fields.map((field) =>
      field.criterionId === "c-technical"
        ? { ...field, criterionId: undefined }
        : field,
    ),
  }));
  const sourcing = (sources?: PlaceRef[]) => ({
    ...criteria,
    items: criteria.items.map((item) =>
      item.id === "c-technical" ? { ...item, sources } : item,
    ),
  });

  it("names the Criterio that no field, section or place it lists as a source feeds", () => {
    expect(
      unfedCriteria(sourcing([{ kind: "annex-field", id: "certificado" }]), {
        annexes: unlinked,
        technicalOffer: [],
      }),
    ).toEqual([
      {
        path: "criteria.items.c-technical",
        message:
          "El criterio «Propuesta técnica» no tiene un campo de Anexo, una sección de la oferta técnica ni un lugar de evidencia que lo alimente.",
      },
    ]);
  });

  it("counts a place the Criterio lists as a source as feeding it", () => {
    expect(
      unfedCriteria(sourcing([{ kind: "annex-field", id: "maquinaria" }]), {
        annexes: unlinked,
        technicalOffer: [],
      }),
    ).toEqual([]);
  });

  it("counts a technical section linked to the Criterio as feeding it", () => {
    expect(
      unfedCriteria(sourcing(undefined), {
        annexes: unlinked,
        technicalOffer,
      }),
    ).toEqual([]);
  });

  it("counts a table column that names the Criterio as feeding it", () => {
    const byColumn = [
      {
        id: "anexo-1",
        title: "Experiencia",
        fields: [
          {
            id: "obras",
            label: "Obras",
            type: "table" as const,
            required: true,
            columns: [
              {
                id: "monto",
                label: "Monto",
                type: "money" as const,
                required: true,
                criterionId: "c-experience",
              },
            ],
          },
        ],
      },
    ];
    const experience = {
      ...criteria,
      items: criteria.items.filter((item) => item.id === "c-experience"),
    };

    expect(
      unfedCriteria(experience, { annexes: byColumn, technicalOffer: [] }),
    ).toEqual([]);
  });

  it("carries the extra fields of a previous Anexo of the same form, without their old Criterio", () => {
    const bidder = annex("Identificación del oferente")?.fields ?? [];

    expect(bidder.filter((field) => field.id === "rut")).toEqual([
      { id: "rut", label: "RUT", type: "text", required: true },
    ]);
    expect(bidder.at(-1)).toEqual({
      id: "giro",
      label: "Giro comercial",
      type: "text",
      required: false,
    });
  });

  it("carries a previous Anexo of no listed form as its own Anexo, unlinked", () => {
    expect(annex("Certificado de visita a terreno")?.fields).toEqual([
      {
        id: "fecha-visita",
        label: "Fecha de la visita",
        type: "date",
        required: true,
      },
    ]);
  });

  it("drops the previous economic Anexo, which priced the previous Partidas", () => {
    expect(
      annexes.flatMap((entry) => entry.fields.map((field) => field.id)),
    ).not.toContain("precio-limpieza");
  });

  it("asks the technical offer for sections that a Criterio evaluates", () => {
    expect(tenderParts.technicalOffer.safeParse(technicalOffer).success).toBe(
      true,
    );
    expect(technicalOffer.map((section) => section.title)).toEqual([
      "Metodología y programa de trabajo",
      "Plan de seguridad y prevención de riesgos",
    ]);
    expect(technicalOffer.map((section) => section.criterionId)).toEqual([
      "c-technical",
      "c-technical",
    ]);
  });
});

describe("weighing the Criterios", () => {
  const evaluation = (input: DraftingInput) =>
    draftBases(input).parts.bases.administrative.find(
      (clause) => clause.title === "Evaluación de las ofertas",
    );
  const priceAndExperience = {
    ...quebradas,
    weights: { economic: 70, experience: 30 },
  };

  it("derives the Criterios from the weights, and states no weight in the evaluation clause or the tie-break", () => {
    const { criteria, bases, technicalOffer } =
      draftBases(priceAndExperience).parts;

    expect(criteria.items.map(({ id, weight }) => [id, weight])).toEqual([
      ["c-economic", 70],
      ["c-experience", 30],
    ]);
    expect(criteria.tieBreak).toEqual(expect.not.stringMatching(/\d/));
    expect(evaluation(priceAndExperience)?.text).toEqual(
      expect.not.stringMatching(/\d/),
    );
    expect(
      publishIssues({ ...demoTender, criteria, bases, technicalOffer }, now),
    ).toEqual(publishIssues({ ...demoTender, bases }, now));
  });

  it("links Anexo fields and technical sections only to the Criterios it drafts", () => {
    const { criteria, annexes, technicalOffer } =
      draftBases(priceAndExperience).parts;
    const links = annexes.flatMap((annex) =>
      annex.fields.flatMap((field) => [
        field.criterionId,
        ...(field.type === "table"
          ? field.columns.map((column) => column.criterionId)
          : []),
      ]),
    );
    const drafted = criteria.items.map((item) => item.id);

    expect(
      links.filter((link) => link !== undefined && !drafted.includes(link)),
    ).toEqual([]);
    expect(technicalOffer).toEqual([]);
    expect(unfedCriteria(criteria, { annexes, technicalOffer })).toEqual([]);
  });

  const stating = (
    subject: Exclude<PreviousClause["subject"], "evaluation">,
    text: string,
  ): DraftingInput => ({
    ...quebradas,
    weights: { economic: 55, experience: 20, technical: 25 },
    requirement: {
      ...quebradas.requirement,
      clauses: [
        ...quebradas.requirement.clauses,
        { subject, title: "Condiciones del Requirente", text },
      ],
    },
  });
  const operative = ({ technical, administrative }: Draft["parts"]["bases"]) =>
    [...technical, ...administrative].flatMap((clause) =>
      typeof clause.text === "string" ? [clause.text] : [],
    );

  it.each([
    [
      "other-administrative",
      "Los criterios de evaluación son precio 90%, experiencia 5% y propuesta técnica 5%.",
    ],
    [
      "other-administrative",
      "Precio 90%, experiencia 5% y propuesta técnica 5%.",
    ],
    ["other-technical", "La propuesta técnica se pondera con un 25%."],
    [
      "other-administrative",
      "Precio / Experiencia / Propuesta técnica: 90% / 5% / 5%.",
    ],
    ["payment", "Precio 60 puntos y experiencia 40 puntos."],
    [
      "other-administrative",
      "Se asignan 60 puntos al precio y 40 puntos a la experiencia.",
    ],
    [
      "other-administrative",
      "Precio 60% y experiencia 40%. El adjudicado puede subcontratar hasta el 30% del servicio.",
    ],
  ] as const)(
    "turns a %s clause that states the evaluation into a Pendiente for Abastecimiento, quoting it",
    (subject, text) => {
      const { bases } = draftBases(
        draftingInput.parse(stating(subject, text)),
      ).parts;
      const located = (["technical", "administrative"] as const).flatMap(
        (part) =>
          bases[part].flatMap((clause, position) =>
            clause.title === "Condiciones del Requirente"
              ? [{ path: `bases.${part}.${position}`, clause }]
              : [],
          ),
      );

      expect(located).toEqual([
        {
          path: expect.any(String),
          clause: {
            id: expect.any(String),
            title: "Condiciones del Requirente",
            text: {
              pending: {
                role: "procurement",
                reason: expect.stringContaining("«" + text + "»"),
              },
            },
            origin: { kind: "requirement" },
          },
        },
      ]);
      expect(operative(bases).filter((words) => words.includes(text))).toEqual(
        [],
      );
      expect(publishIssues({ ...demoTender, bases }, now)).toContainEqual({
        path: located.at(0)?.path + ".text",
        message: "Dato pendiente: procurement.",
      });
    },
  );

  it("reads the whole scope before splitting it, so a schedule split across two clauses still becomes Pendientes for Abastecimiento", () => {
    const objective =
      "x".repeat(19958) + " Precio / Experiencia / Propuesta técnica:";
    const { bases } = draftBases(
      draftingInput.parse({
        ...quebradas,
        requirement: {
          ...quebradas.requirement,
          objective,
          scope: "90% / 5% / 5%",
        },
      }),
    ).parts;
    const scope = bases.technical.flatMap((clause, index) =>
      clause.title === "Objeto y alcance del servicio"
        ? [{ path: `bases.technical.${index}.text`, text: clause.text }]
        : [],
    );

    expect(objective).toHaveLength(20000);
    expect(scope.length).toBeGreaterThan(1);
    expect(scope.map((clause) => clause.text)).toEqual(
      scope.map(() => ({
        pending: { role: "procurement", reason: expect.any(String) },
      })),
    );
    expect(publishIssues({ ...demoTender, bases }, now)).toEqual(
      expect.arrayContaining(
        scope.map((clause) => ({
          path: clause.path,
          message: "Dato pendiente: procurement.",
        })),
      ),
    );
  });

  it.each([
    ["Subfactores técnicos", "Experiencia del equipo 10 y metodología 5."],
    ["Precio / Experiencia / Propuesta técnica", "90% / 5% / 5%."],
  ])(
    "reads the title «%s» with its text, so a sign of an evaluation in the title still makes a Pendiente for Abastecimiento",
    (title, text) => {
      const { bases } = draftBases({
        ...quebradas,
        requirement: {
          ...quebradas.requirement,
          clauses: [
            ...quebradas.requirement.clauses,
            { subject: "other-administrative", title, text },
          ],
        },
      }).parts;

      expect(
        bases.administrative.find((clause) => clause.title === title)?.text,
      ).toEqual({
        pending: {
          role: "procurement",
          reason: expect.stringContaining("«" + text + "»"),
        },
      });
    },
  );

  it("turns a carried clause that states the evaluation into a Pendiente for Abastecimiento, keeping its citation", () => {
    const factors: PreviousClause = {
      id: "ba-11",
      subject: "other-administrative",
      title: "Factores",
      text: "Factores de evaluación: precio 70% y experiencia 30%.",
      citation: cite(16, "Factores de evaluación"),
    };

    expect(
      draftBases(withPrevious(factors)).parts.bases.administrative.find(
        (clause) => clause.title === "Factores",
      ),
    ).toEqual({
      id: expect.any(String),
      title: "Factores",
      text: {
        pending: {
          role: "procurement",
          reason: expect.stringContaining("«" + factors.text + "»"),
        },
      },
      origin: { kind: "previous-tender", citation: factors.citation },
    });
  });

  it("turns a clause titled as the evaluation of the offers whose text scores into a Pendiente for Abastecimiento, keeping its citation", () => {
    const titled: PreviousClause = {
      id: "ba-12",
      subject: "other-administrative",
      title: "Evaluación de las ofertas",
      text: "La comisión asigna a cada oferta un puntaje de 0 a 100.",
      citation: cite(17, "La comisión asigna"),
    };
    const { bases } = draftBases(withPrevious(titled)).parts;
    const index = bases.administrative.findIndex(
      (clause) =>
        clause.origin.kind === "previous-tender" &&
        clause.title === titled.title,
    );

    expect(bases.administrative.at(index)).toEqual({
      id: expect.any(String),
      title: titled.title,
      text: {
        pending: {
          role: "procurement",
          reason: expect.stringContaining("«" + titled.text + "»"),
        },
      },
      origin: { kind: "previous-tender", citation: titled.citation },
    });
    expect(publishIssues({ ...demoTender, bases }, now)).toContainEqual({
      path: `bases.administrative.${index}.text`,
      message: "Dato pendiente: procurement.",
    });
  });

  it.each([
    [
      "subcontracting",
      "El adjudicado puede subcontratar hasta el 30% del servicio.",
    ],
    [
      "payment",
      "El precio se paga 50% al inicio y 50% al término del contrato.",
    ],
    ["payment", "El puntaje de cada oferta define el orden de adjudicación."],
    [
      "reporting",
      "El adjudicado reporta mensualmente el puntaje de la encuesta de satisfacción.",
    ],
    [
      "payment",
      "El precio se reajusta cada año según el promedio ponderado del IPC.",
    ],
    [
      "other-administrative",
      "La evaluación de las ofertas se realiza dentro de 5 días hábiles desde la apertura.",
    ],
    [
      "payment",
      "El precio se paga 50% al inicio y 50% previa revisión de la calidad técnica.",
    ],
  ] as const)(
    "keeps a %s clause with no high-precision sign of an evaluation",
    (subject, text) => {
      const { bases } = draftBases(stating(subject, text)).parts;

      expect(operative(bases)).toContain(text);
    },
  );

  it("keeps a clause titled «Evaluación y adjudicación» whose text only describes the commission", () => {
    const commission: PreviousClause = {
      id: "ba-14",
      subject: "other-administrative",
      title: "Evaluación y adjudicación",
      text: "La comisión evaluadora la integran tres funcionarios municipales.",
      citation: cite(18, "La comisión evaluadora"),
    };

    expect(
      draftBases(withPrevious(commission)).parts.bases.administrative.find(
        (clause) => clause.title === commission.title,
      )?.text,
    ).toBe(commission.text);
  });

  it("refuses a Requerimiento clause on the evaluation, which it states as weights", () => {
    const stated = {
      ...quebradas,
      requirement: {
        ...quebradas.requirement,
        clauses: [
          {
            subject: "evaluation",
            title: "Evaluación",
            text: "Precio 70% y experiencia 30%.",
          },
        ],
      },
    };

    expect(draftingInput.safeParse(stated).success).toBe(false);
  });

  it.each(["objective", "scope", "exclusions"])(
    "refuses to draft from a Requerimiento whose %s is still a Pendiente",
    (field) => {
      const unresolved = {
        ...quebradas,
        requirement: {
          ...quebradas.requirement,
          [field]: {
            pending: { role: "requester", reason: "Falta en la Ficha." },
          },
        },
      };

      expect(draftingInput.safeParse(unresolved).success).toBe(false);
    },
  );

  it("leaves missing weights as a Pendiente for Abastecimiento", () => {
    const unweighed = { ...quebradas, weights: undefined };
    const { criteria, bases } = draftBases(unweighed).parts;
    const pending = {
      pending: {
        role: "procurement",
        reason: expect.stringContaining(
          "Reglamento de la Ley N° 19.886, art. 55",
        ),
      },
    };

    expect(criteria).toEqual({ items: [], tieBreak: pending });
    expect(publishIssues({ ...demoTender, criteria, bases }, now)).toEqual(
      expect.arrayContaining([
        { path: "criteria.tieBreak", message: "Dato pendiente: procurement." },
      ]),
    );
  });

  it("scores the technical proposal by the rubric it is given, naming each place by the kind and id it lists as a source", () => {
    const technical = draft.parts.criteria.items.find(
      (item) => item.id === "c-technical",
    );

    expect(technical?.formula).toBe(
      "(puntos obtenidos / 100) × 100. Maquinaria, según la maquinaria propia destinada al servicio en el campo «maquinaria» de los Anexos, da una sola vez los puntos del umbral más alto que cumple, y 0 puntos si no cumple ninguno: 20 puntos si declara uno o dos equipos propios; 40 puntos si declara tres o más equipos propios. Metodología: 30 puntos si la sección «metodologia» de la oferta técnica acredita la secuencia de faenas y los recursos de cada Partida, y 0 puntos si no. Seguridad: 30 puntos si la sección «seguridad» de la oferta técnica acredita las medidas de control de cada riesgo de las faenas, y 0 puntos si no.",
    );
    expect(technical?.sources).toEqual([
      { kind: "annex-field", id: "maquinaria" },
      { kind: "technical-section", id: "metodologia" },
      { kind: "technical-section", id: "seguridad" },
    ]);
  });

  it("refuses thresholds whose highest does not give the sub-factor's points", () => {
    const unreachable = {
      ...quebradas,
      rubric: [
        {
          factor: "Maquinaria",
          points: 40,
          evidence: "la maquinaria propia destinada al servicio",
          source: { kind: "annex-field", id: "maquinaria" },
          award: {
            kind: "thresholds",
            thresholds: [{ points: 30, when: "declara un equipo propio" }],
          },
        },
      ],
    };

    expect(
      draftingInput
        .safeParse(unreachable)
        .error?.issues.map((issue) => issue.path.join(".")),
    ).toEqual(["rubric.0.award.thresholds"]);
  });

  const machinery = (thresholds: { points: number; when: string }[]) => ({
    ...quebradas,
    weights: { economic: 55, experience: 20, technical: 25 },
    rubric: [
      {
        factor: "Maquinaria",
        points: 100,
        evidence: "la maquinaria propia destinada al servicio",
        source: { kind: "annex-field", id: "maquinaria" },
        award: { kind: "thresholds", thresholds },
      },
    ],
  });

  it("states that a sub-factor gives the points of the highest threshold it meets, once, and 0 when it meets none", () => {
    const overlapping = draftingInput.parse(
      machinery([
        { points: 50, when: "declara uno o más equipos propios" },
        { points: 100, when: "declara tres o más equipos propios" },
      ]),
    );

    expect(
      draftBases(overlapping).parts.criteria.items.find(
        (item) => item.id === "c-technical",
      )?.formula,
    ).toEqual(
      expect.stringContaining(
        "da una sola vez los puntos del umbral más alto que cumple, y 0 puntos si no cumple ninguno: 50 puntos si declara uno o más equipos propios; 100 puntos si declara tres o más equipos propios.",
      ),
    );
  });

  it.each([
    ["fall", [100, 50]],
    ["repeat a step", [50, 50, 100]],
  ])("refuses thresholds whose points %s instead of rising", (_, points) => {
    const unordered = machinery(
      points.map((step, index) => ({
        points: step,
        when: "declara " + (index + 1) + " equipos propios",
      })),
    );

    expect(
      draftingInput
        .safeParse(unordered)
        .error?.issues.map((issue) => [issue.path.join("."), issue.message]),
    ).toEqual([
      [
        "rubric.0.award.thresholds",
        "Cada umbral debe dar más puntos que el anterior.",
      ],
    ]);
  });

  it("accepts an Anexo of the draft as the place of a sub-factor's evidence", () => {
    const declared = draftingInput.parse({
      ...quebradas,
      rubric: [
        {
          factor: "Declaraciones",
          points: 100,
          evidence: "las declaraciones juradas firmadas",
          source: { kind: "annex", id: "anexo-4" },
          award: { kind: "binary" },
        },
      ],
    });

    expect(
      draftBases(declared).parts.criteria.items.find(
        (item) => item.id === "c-technical",
      )?.formula,
    ).toBe(
      "(puntos obtenidos / 100) × 100. Declaraciones: 100 puntos si el Anexo «anexo-4» acredita las declaraciones juradas firmadas, y 0 puntos si no.",
    );
  });

  const certificate = {
    factor: "Certificación ISO 9001",
    points: 100,
    evidence: "Certificado ISO 9001 en Anexo N° 8",
  };
  const partner = {
    id: "anexo-9",
    kind: "other",
    title: "Socios",
    fields: [
      { id: "rut", label: "RUT del socio", type: "text", required: true },
    ],
    citation: cite(27, "Anexo N° 9"),
  } as const;

  it.each([
    ["names no place in the offer and no award", certificate],
    [
      "names an Anexo the draft lacks",
      {
        ...certificate,
        source: { kind: "annex", id: "anexo-8" },
        award: { kind: "binary" },
      },
    ],
    [
      "names a field that two Anexos hold",
      {
        ...certificate,
        source: { kind: "annex-field", id: "rut" },
        award: { kind: "binary" },
      },
    ],
    [
      "names a field of the draft as a technical section",
      {
        ...certificate,
        source: { kind: "technical-section", id: "maquinaria" },
        award: { kind: "binary" },
      },
    ],
    [
      "gives no award",
      {
        ...certificate,
        source: { kind: "technical-section", id: "metodologia" },
      },
    ],
  ] as const)(
    "leaves the technical formula as a Pendiente for Abastecimiento when a sub-factor %s",
    (_, factor) => {
      const tender = written(
        draftBases(
          draftingInput.parse({
            ...quebradas,
            rubric: [factor],
            previous: {
              ...quebradas.previous,
              annexes: [...quebradas.previous.annexes, partner],
            },
          }),
        ),
      );
      const index = tender.criteria?.items.findIndex(
        (item) => item.id === "c-technical",
      );

      expect(tender.criteria?.items.at(index ?? -1)?.formula).toEqual({
        pending: {
          role: "procurement",
          reason: expect.stringContaining("«Certificación ISO 9001»"),
        },
      });
      expect(publishIssues(tender, now)).toContainEqual({
        path: `criteria.items.${index}.formula`,
        message: "Dato pendiente: procurement.",
      });
    },
  );

  it("leaves the technical formula as a Pendiente for Abastecimiento without a rubric, so the tender cannot publish", () => {
    const unscored = {
      ...quebradas,
      weights: { economic: 55, experience: 20, technical: 25 },
      rubric: undefined,
    };
    const tender = written(draftBases(unscored));
    const index = tender.criteria?.items.findIndex(
      (item) => item.id === "c-technical",
    );

    expect(tender.criteria?.items.at(index ?? -1)?.formula).toEqual({
      pending: {
        role: "procurement",
        reason: expect.stringContaining("Propuesta técnica"),
      },
    });
    expect(publishIssues(tender, now)).toContainEqual({
      path: `criteria.items.${index}.formula`,
      message: "Dato pendiente: procurement.",
    });
  });

  it("leaves weights that do not sum 100 as a Pendiente for Abastecimiento, naming the sum", () => {
    const short = { ...quebradas, weights: { economic: 60, experience: 30 } };
    const { criteria } = draftBases(short).parts;

    expect(criteria.items).toEqual([]);
    expect(criteria.tieBreak).toEqual({
      pending: {
        role: "procurement",
        reason: expect.stringContaining("suman 90"),
      },
    });
  });
});

describe("drafting the Requisitos", () => {
  const { requisites } = draft.parts;

  it("asks the bidder to present every Anexo and to price each Partida in the economic offer", () => {
    expect(tenderParts.requisites.safeParse(requisites).success).toBe(true);
    expect(requisites).toEqual([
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
    ]);
  });

  it("names no Anexo by number or title, so reordering or removing the Anexos leaves no Requisito pointing elsewhere", () => {
    const tender = written(draft);
    const data = applyTenderWrite({ status: "draft", data: tender }, "user", {
      part: "annexes",
      value: (tender.annexes ?? []).slice(1).toReversed(),
    });
    const described = publicTender(data).requisites.map(
      (requisite) => requisite.description,
    );

    expect(
      described.filter(
        (description) =>
          /Anexo N°/.test(description) ||
          draft.parts.annexes.some((annex) =>
            description.includes(annex.title),
          ),
      ),
    ).toEqual([]);
  });
});

describe("proposing guarantees, fines and the evaluation clause from the norm", () => {
  const { administrative: clauses } = draft.parts.bases;
  const titled = (title: string, list = clauses) =>
    list.find((clause) => clause.title === title);

  it.each([
    ["Garantía de seriedad de la oferta", 52],
    ["Garantía de fiel cumplimiento", 121],
    ["Multas", 136],
  ])(
    "leaves «%s» as a Pendiente for the legal role under art. %i",
    (title, article) => {
      const clause = titled(title);
      const cited = "Reglamento de la Ley N° 19.886, art. " + article;

      expect(clause?.origin).toEqual({ kind: "regulation", article: cited });
      expect(clause?.text).toEqual({
        pending: { role: "legal", reason: expect.stringContaining(cited) },
      });
      expect(JSON.stringify(clause)).not.toMatch(/\d\s*%/);
    },
  );

  it("keeps the tender from publishing until the legal role sets each value", () => {
    const index = (title: string) =>
      clauses.findIndex((clause) => clause.title === title);

    expect(
      publishIssues({ ...demoTender, bases: draft.parts.bases }, now),
    ).toEqual(
      [
        "Garantía de seriedad de la oferta",
        "Garantía de fiel cumplimiento",
        "Multas",
      ].map((title) => ({
        path: `bases.administrative.${index(title)}.text`,
        message: "Dato pendiente: legal.",
      })),
    );
  });

  it("points the evaluation clause to the Criterios and their tie-break, under art. 55", () => {
    expect(titled("Evaluación de las ofertas")).toMatchObject({
      text: expect.stringMatching(/Criterios de evaluación.*desempate/),
      origin: {
        kind: "regulation",
        article: "Reglamento de la Ley N° 19.886, art. 55",
      },
    });
  });

  it("sets aside a previous clause on a guarantee, the fines or the evaluation", () => {
    const bond: PreviousClause = {
      id: "ba-4",
      subject: "performance-bond",
      title: "Garantía de fiel cumplimiento",
      text: "Garantía del 5% del contrato según el artículo 68 del Decreto 250.",
      citation: cite(12, "artículo 68 del Decreto 250"),
    };
    const weights: PreviousClause = {
      id: "ba-9",
      subject: "evaluation",
      title: "Criterios",
      text: "Precio 70% y experiencia 30%.",
      citation: cite(13, "Precio 70%"),
    };
    const result = draftBases(withPrevious(bond, weights));

    expect(
      result.parts.bases.administrative.filter(
        (clause) => clause.origin.kind === "previous-tender",
      ),
    ).toHaveLength(1);
    expect(result.conflicts.slice(-2)).toStrictEqual([
      {
        clauseId: "ba-4",
        subject: "performance-bond",
        citation: bond.citation,
        winner: "regulation",
      },
      {
        clauseId: "ba-9",
        subject: "evaluation",
        citation: weights.citation,
        winner: "regulation",
      },
    ]);
  });

  it.each([
    ["bid-bond", "Garantía de seriedad de la oferta"],
    ["performance-bond", "Garantía de fiel cumplimiento"],
    ["fines", "Multas"],
  ] as const)(
    "records the Requerimiento's wording on %s as the proposal inside the one legal Pendiente",
    (subject, title) => {
      const stated = {
        subject,
        title: "Propuesta del Requirente",
        text: "Se aplica según la tabla por definir del Requirente.",
      } as const;
      const previous: PreviousClause = {
        id: "ba-5",
        subject,
        title,
        text: "Según las bases anteriores.",
        citation: cite(12, "bases anteriores"),
      };
      const result = draftBases({
        ...withPrevious(previous),
        requirement: {
          ...quebradas.requirement,
          clauses: [...quebradas.requirement.clauses, stated],
        },
      });
      const { administrative: drafted } = result.parts.bases;
      const index = drafted.findIndex((clause) => clause.title === title);

      expect(
        drafted.filter(
          (clause) => clause.title === title || clause.title === stated.title,
        ),
      ).toEqual([
        {
          id: expect.any(String),
          title,
          text: {
            pending: {
              role: "legal",
              reason: expect.stringContaining(
                "El Requerimiento propone: «Propuesta del Requirente: Se aplica según la tabla por definir del Requirente.»",
              ),
            },
          },
          origin: { kind: "regulation", article: expect.any(String) },
        },
      ]);
      expect(result.conflicts.at(-1)).toStrictEqual({
        clauseId: "ba-5",
        subject,
        citation: previous.citation,
        winner: "regulation",
        proposal: "requirement",
      });
      expect(
        publishIssues({ ...demoTender, bases: result.parts.bases }, now),
      ).toContainEqual({
        path: `bases.administrative.${index}.text`,
        message: "Dato pendiente: legal.",
      });
    },
  );

  it("leaves one operative fine once the legal role resolves its Pendiente", () => {
    const daily = {
      subject: "fines",
      title: "Multa por atraso",
      text: "Se aplica una multa diaria de 5% del valor mensual del contrato.",
    } as const;
    const decided =
      "Se aplica una multa diaria de 1% del valor mensual del contrato.";
    const { bases } = draftBases({
      ...quebradas,
      requirement: {
        ...quebradas.requirement,
        clauses: [...quebradas.requirement.clauses, daily],
      },
    }).parts;
    const resolved = {
      ...bases,
      administrative: bases.administrative.map((clause) =>
        clause.title === "Multas" ? { ...clause, text: decided } : clause,
      ),
    };
    const fines = [...resolved.technical, ...resolved.administrative].flatMap(
      (clause) =>
        typeof clause.text === "string" && /multa/i.test(clause.text)
          ? [clause.text]
          : [],
    );

    expect(fines).toEqual([decided]);
    expect(
      publishIssues({ ...demoTender, bases: resolved }, now).map(
        (issue) => issue.message,
      ),
    ).toEqual(["Dato pendiente: legal.", "Dato pendiente: legal."]);
  });
});

function refusal(run: () => void) {
  try {
    run();
  } catch (error) {
    if (error instanceof Rejected) return error.issues;
  }

  throw new Error("Expected a Rejected error.");
}

const sample = (field: ScalarField) =>
  ({
    text: "Dato del oferente",
    number: 2,
    money: 150000000,
    date: "2025-06-30",
    boolean: true,
  })[field.type];

function completeOffer(tender: PublicTender): OfferDocument {
  return {
    annexes: Object.fromEntries(
      tender.annexes.map((annex) => [
        annex.id,
        Object.fromEntries(
          annex.fields.map((field) => [
            field.id,
            field.type === "table"
              ? [
                  Object.fromEntries(
                    field.columns.map((column) => [column.id, sample(column)]),
                  ),
                ]
              : sample(field),
          ]),
        ),
      ]),
    ),
    technical: Object.fromEntries(
      tender.technicalOffer.map((section) => [section.id, "Desarrollo."]),
    ),
    apu: structures(tender),
    economic: Object.fromEntries(
      tender.items.map((item) => [item.id, priced(5000)]),
    ),
  };
}

type Json =
  | string
  | number
  | boolean
  | null
  | undefined
  | Json[]
  | { [key: string]: Json };

function vandalize(node: Json): void {
  if (Array.isArray(node))
    node.forEach((child, index) => {
      if (typeof child === "object" && child !== null) vandalize(child);
      else node[index] = "cambiado";
    });
  else if (typeof node === "object" && node !== null)
    for (const key of Object.keys(node)) {
      const child = node[key];

      if (typeof child === "object" && child !== null) vandalize(child);
      else node[key] = "cambiado";
    }
}

describe("drafting twice", () => {
  it.each([
    ["the demo's proposed weights", proposal],
    ["no weights", undefined],
  ])(
    "returns fresh data with %s, so changing one draft leaves the next intact",
    (_, weights) => {
      const fresh = () =>
        draftingInput.parse({ ...structuredClone(quebradas), weights });
      const expected = structuredClone(draftBases(fresh()));

      vandalize(draftBases(fresh()));

      expect(draftBases(fresh())).toEqual(expected);
    },
  );

  it("shares no citation between two drafts of the same input", () => {
    const input = structuredClone(withPrevious(termination));
    const expected = structuredClone(draftBases(input));

    vandalize(draftBases(input));

    expect(draftBases(input)).toEqual(expected);
  });
});

describe("drafting from the longest valid input", () => {
  const longest = (word: string) =>
    (word + " ").repeat(20000 / (word.length + 1)).trim();
  const citation = cite(1, "x".repeat(500));
  const input = draftingInput.parse({
    weights: proposal,
    rubric: Array.from({ length: 10 }, () => ({
      factor: longest("factor").slice(0, 200).trim(),
      points: 100,
      evidence: longest("evidencia").slice(0, 500).trim(),
      source: { kind: "annex-field", id: "g".repeat(64) },
      award: {
        kind: "thresholds",
        thresholds: [25, 50, 100].map((points) => ({
          points,
          when: longest("umbral").slice(0, 300).trim(),
        })),
      },
    })),
    requirement: {
      objective: longest("objetivo"),
      scope: longest("alcance"),
      exclusions: [longest("exclusion"), longest("otra")],
      clauses: [
        {
          subject: "other-technical",
          title: longest("titulo"),
          text: longest("texto"),
        },
        {
          subject: "fines",
          title: longest("multa"),
          text: longest("multa"),
        },
        {
          subject: "other-administrative",
          title: longest("puntaje"),
          text: longest("puntaje"),
        },
      ],
    },
    items: [
      {
        id: "p".repeat(64),
        description: longest("partida"),
        unit: "m".repeat(20000),
        quantity: 1,
        specifications: longest("detalle"),
      },
    ],
    previous: {
      clauses: [
        {
          id: "c".repeat(64),
          subject: "termination",
          title: longest("termino"),
          text: "Según el Decreto 250. " + longest("causal").slice(22),
          citation,
        },
      ],
      annexes: (["bidder", "other"] as const).map((kind, index) => ({
        id: "anexo-" + index + "-" + "a".repeat(56),
        kind,
        title: longest("anexo"),
        fields: [
          {
            id: (kind === "other" ? "g" : "f").repeat(64),
            label: longest("campo"),
            type: "text",
            required: true,
          },
        ],
        citation,
      })),
    },
  });

  it("drafts every part so the bases-writer write accepts it", () => {
    const { parts } = draftBases(input);

    expect(
      parts.criteria.items.find((item) => item.id === "c-technical")?.formula,
    ).toEqual(expect.any(String));
    const writes: TenderWrite[] = [
      { part: "requisites", value: parts.requisites },
      { part: "criteria", value: parts.criteria },
      { part: "bases", value: parts.bases },
      { part: "annexes", value: parts.annexes },
      { part: "technicalOffer", value: parts.technicalOffer },
    ];

    expect(
      writes.flatMap(
        (write) =>
          tenderWrite
            .safeParse(write)
            .error?.issues.map((issue) => issue.path.join(".")) ?? [],
      ),
    ).toEqual([]);
  });
});

function written({ parts }: Draft): TenderDocument {
  const writes: TenderWrite[] = [
    { part: "requisites", value: parts.requisites },
    { part: "criteria", value: parts.criteria },
    { part: "bases", value: parts.bases },
    { part: "annexes", value: parts.annexes },
    { part: "technicalOffer", value: parts.technicalOffer },
  ];

  return writes.reduce<TenderDocument>(
    (data, write) =>
      applyTenderWrite({ status: "draft", data }, "bases-writer", write),
    demoTender,
  );
}

describe("the drafted parts in the tender", () => {
  const tender = written(draft);

  it("shows an origin on every clause and a citation on every carried one", () => {
    const { technical: written = [], administrative: rest = [] } =
      tender.bases ?? {};
    const origins = [...written, ...rest].map((clause) => clause.origin);

    expect(new Set(origins.map((origin) => origin.kind))).toEqual(
      new Set(["requirement", "previous-tender", "regulation"]),
    );
    expect(
      origins.every(
        (origin) => origin.kind !== "previous-tender" || origin.citation,
      ),
    ).toBe(true);
  });

  it("are accepted by the bases-writer write and block publishing only on the legal Pendientes", () => {
    expect(publishIssues(tender, now).map((issue) => issue.message)).toEqual([
      "Dato pendiente: legal.",
      "Dato pendiente: legal.",
      "Dato pendiente: legal.",
    ]);
  });

  it("publish only the weights the Criterios hold after the person rewrites them", () => {
    const settled = (clauses: Draft["parts"]["bases"]["administrative"]) =>
      clauses.map((clause) =>
        typeof clause.text === "string"
          ? clause
          : { ...clause, text: "Valor fijado por el rol legal." },
      );
    const { technical, administrative } = draft.parts.bases;
    const resolved = applyTenderWrite(
      { status: "draft", data: tender },
      "user",
      {
        part: "bases",
        value: { technical, administrative: settled(administrative) },
      },
    );
    const reweighed = new Map([
      ["c-economic", 90],
      ["c-experience", 5],
      ["c-technical", 5],
    ]);
    const data = applyTenderWrite({ status: "draft", data: resolved }, "user", {
      part: "criteria",
      value: {
        ...draft.parts.criteria,
        items: draft.parts.criteria.items.map((item) => ({
          ...item,
          weight: reweighed.get(item.id) ?? item.weight,
        })),
      },
    });
    const published = publicTender(data);
    const stated = [
      ...published.bases.technical,
      ...published.bases.administrative,
    ].flatMap((clause) =>
      typeof clause.text === "string"
        ? (clause.text.match(/\d+(?:[.,]\d+)?\s*%/g) ?? [])
        : [],
    );

    expect(publishIssues(data, now)).toEqual([]);
    expect(published.criteria.items.map((item) => item.weight)).toEqual([
      90, 5, 5,
    ]);
    expect(stated).toEqual([]);
  });

  it("refuse to publish once an edit removes a place the rubric scores", () => {
    const data = applyTenderWrite({ status: "draft", data: tender }, "user", {
      part: "technicalOffer",
      value: (tender.technicalOffer ?? []).filter(
        (section) => section.id !== "metodologia",
      ),
    });
    const index =
      data.criteria?.items.findIndex((item) => item.id === "c-technical") ?? -1;

    expect(data.criteria?.items.at(index)?.sources).toEqual([
      { kind: "annex-field", id: "maquinaria" },
      { kind: "technical-section", id: "metodologia" },
      { kind: "technical-section", id: "seguridad" },
    ]);
    expect(publishIssues(data, now)).toContainEqual({
      path: `criteria.items.${index}.sources.1`,
      message:
        "El Criterio «Propuesta técnica» toma evidencia de la sección «metodologia» de la oferta técnica, que la Licitación no tiene.",
    });
  });

  it("keep the drafted tie-break true after the person reorders the weights", () => {
    const reweighed = new Map([
      ["c-economic", 20],
      ["c-experience", 50],
      ["c-technical", 30],
    ]);
    const data = applyTenderWrite({ status: "draft", data: tender }, "user", {
      part: "criteria",
      value: {
        ...draft.parts.criteria,
        items: draft.parts.criteria.items.map((item) => ({
          ...item,
          weight: reweighed.get(item.id) ?? item.weight,
        })),
      },
    });
    const { criteria } = publicTender(data);

    expect(
      criteria.items.filter(
        (item) =>
          typeof criteria.tieBreak === "string" &&
          criteria.tieBreak.includes(item.name),
      ),
    ).toEqual([]);
  });

  it("let Bob price each Partida once, in the economic offer, and submit", () => {
    const published = publicTender(tender);

    expect(submitIssues(completeOffer(published), published)).toEqual([]);
  });

  it("let a bidder declare zero similar services and still submit", () => {
    const published = publicTender(tender);
    const offer = completeOffer(published);
    const none = {
      ...offer,
      annexes: {
        ...offer.annexes,
        "anexo-2": { "servicios-similares": [] },
      },
    };

    expect(submitIssues(none, published)).toEqual([]);
  });

  it("give Bob Anexo fields to fill and refuse a renamed one at its path", () => {
    const published = publicTender(tender);
    const write = (fields: Record<string, boolean | number>) => () =>
      applyOfferWrite(
        { status: "draft", data: {} },
        published,
        "legal-analyst",
        { part: "annexes", value: { "anexo-4": fields } },
      );

    expect(write({ "acepta-bases": true, "pacto-integridad": true })()).toEqual(
      {
        annexes: {
          "anexo-4": { "acepta-bases": true, "pacto-integridad": true },
        },
      },
    );
    expect(
      refusal(write({ "acepta-bases": true, "precio-renombrado": 1200 })),
    ).toEqual([
      {
        path: "annexes.anexo-4.precio-renombrado",
        message:
          "El campo precio-renombrado no existe en el formato publicado.",
      },
    ]);
  });
});

describe("a previous Anexo that asks a price", () => {
  const field = (
    id: string,
    label: string,
    type: ScalarField["type"],
  ): ScalarField => ({ id, label, type, required: true });
  const quoted = draftBases({
    ...quebradas,
    previous: {
      ...quebradas.previous,
      annexes: [
        {
          id: "anexo-1",
          kind: "bidder",
          title: "Identificación",
          fields: [
            field("tarifa-hora", "Tarifa por hora", "number"),
            field("precio-unitario", "Neto ofertado", "number"),
            field("iva", "Declara que el precio incluye IVA", "boolean"),
          ],
          citation: cite(20, "Anexo N° 1"),
        },
        {
          id: "anexo-5",
          kind: "other",
          title: "Plan de trabajo",
          fields: [
            field("plan", "Plan de trabajo", "text"),
            field("precio-limpieza", "Precio unitario de Limpieza", "money"),
            {
              id: "desglose",
              label: "Desglose por Partida",
              type: "table",
              required: true,
              columns: [
                field("partida", "Partida", "text"),
                field("unitario", "Valor unitario", "number"),
                field("neto", "Neto por m²", "number"),
                field("plazo", "Fecha de término", "date"),
              ],
            },
          ],
          citation: cite(24, "Anexo N° 5"),
        },
        {
          id: "anexo-7",
          kind: "other",
          title: "Cotización",
          fields: [field("total", "Total", "money")],
          citation: cite(26, "Anexo N° 7"),
        },
      ],
    },
  });
  const { annexes } = quoted.parts;

  it("keeps the rest of a mixed form and drops each field or column that asks a price", () => {
    expect(
      annexes.map(({ title, fields }) => [
        title,
        fields.map((entry) =>
          entry.type === "table"
            ? [entry.id, entry.columns.map((column) => column.id)]
            : entry.id,
        ),
      ]),
    ).toEqual([
      [
        "Identificación del oferente",
        [
          "razon-social",
          "rut",
          "domicilio",
          "representante",
          "rut-representante",
          "correo",
          "telefono",
          "iva",
        ],
      ],
      [
        "Experiencia del oferente",
        [["servicios-similares", expect.any(Array)]],
      ],
      ["Maquinaria y equipos", [["maquinaria", expect.any(Array)]]],
      [
        "Declaraciones juradas",
        [
          "acepta-bases",
          "sin-inhabilidades",
          "conoce-lugares",
          "pacto-integridad",
        ],
      ],
      ["Plan de trabajo", ["plan", ["desglose", ["partida", "plazo"]]]],
    ]);
  });

  it("refuses any number in a table keyed by Partida, so a Partida has no second price there", () => {
    const published = publicTender(written(quoted));

    expect(
      refusal(() =>
        applyOfferWrite(
          { status: "draft", data: {} },
          published,
          "legal-analyst",
          {
            part: "annexes",
            value: {
              "anexo-5": {
                plan: "Faenas",
                desglose: [{ partida: "p1", neto: 200 }],
              },
            },
          },
        ),
      ),
    ).toEqual([
      {
        path: "annexes.anexo-5.desglose.0.neto",
        message: "El campo neto no existe en el formato publicado.",
      },
    ]);
  });

  it("refuses a second price for a Partida in the Anexo, so the economic offer holds the only one", () => {
    const published = publicTender(written(quoted));

    expect(
      refusal(() =>
        applyOfferWrite(
          { status: "draft", data: {} },
          published,
          "legal-analyst",
          {
            part: "annexes",
            value: { "anexo-5": { plan: "Faenas", "precio-limpieza": 150000 } },
          },
        ),
      ),
    ).toEqual([
      {
        path: "annexes.anexo-5.precio-limpieza",
        message: "El campo precio-limpieza no existe en el formato publicado.",
      },
    ]);
    expect(submitIssues(completeOffer(published), published)).toEqual([]);
  });
});

describe("a previous Anexo that asks a figure per Partida", () => {
  const field = (
    id: string,
    label: string,
    type: ScalarField["type"],
  ): ScalarField => ({ id, label, type, required: true });
  const keyed = draftBases({
    ...quebradas,
    previous: {
      ...quebradas.previous,
      annexes: [
        {
          id: "anexo-5",
          kind: "other",
          title: "Desglose",
          fields: [
            field("plan", "Plan de trabajo", "text"),
            {
              id: "desglose",
              label: "Desglose por Partida",
              type: "table",
              required: true,
              columns: [
                field("partida", "Partida", "text"),
                field("neto", "Neto por m²", "text"),
              ],
            },
            {
              id: "avance",
              label: "Avance por Partida",
              type: "table",
              required: true,
              columns: [
                field("partida", "Partida", "text"),
                field("neto", "Neto por m²", "text"),
                field("plazo", "Fecha de término", "date"),
                field("propio", "Con equipo propio", "boolean"),
              ],
            },
            {
              id: "grilla",
              label: "Grilla",
              type: "table",
              required: true,
              columns: [
                field("concepto", "Concepto", "text"),
                field("p1", "Limpieza manual", "number"),
                field("p2", "Transporte", "number"),
              ],
            },
            field("p1", "Limpieza manual de cauces", "text"),
            field("partida-2", "Partida 2", "number"),
            field(
              "cada-partida",
              "Declara ejecutar cada Partida con personal propio",
              "boolean",
            ),
          ],
          citation: cite(24, "Anexo N° 5"),
        },
      ],
    },
  });
  const published = publicTender(written(keyed));
  const write = (value: NonNullable<OfferDocument["annexes"]>) => () =>
    applyOfferWrite({ status: "draft", data: {} }, published, "legal-analyst", {
      part: "annexes",
      value,
    });

  it("keeps only the key, dates and yes-or-no columns of a table keyed by Partida, and drops a field or table keyed by a Partida id", () => {
    expect(
      keyed.parts.annexes
        .find((annex) => annex.title === "Desglose")
        ?.fields.map((entry) =>
          entry.type === "table"
            ? [entry.id, entry.columns.map((column) => column.id)]
            : entry.id,
        ),
    ).toEqual([
      "plan",
      ["avance", ["partida", "plazo", "propio"]],
      "cada-partida",
    ]);
  });

  it("refuses a figure in a text column of a table keyed by Partida, so a Partida has no second price there", () => {
    expect(
      refusal(
        write({ "anexo-5": { desglose: [{ partida: "p1", neto: "200" }] } }),
      ),
    ).toEqual([
      {
        path: "annexes.anexo-5.desglose",
        message: "El campo desglose no existe en el formato publicado.",
      },
    ]);
    expect(
      refusal(
        write({
          "anexo-5": {
            avance: [
              { partida: "p1", neto: "200", plazo: "2027-01-31", propio: true },
            ],
          },
        }),
      ),
    ).toEqual([
      {
        path: "annexes.anexo-5.avance.0.neto",
        message: "El campo neto no existe en el formato publicado.",
      },
    ]);
    expect(submitIssues(completeOffer(published), published)).toEqual([]);
  });
});

function settledLegal(data: TenderDocument): TenderDocument {
  const settle = (clauses: Draft["parts"]["bases"]["administrative"]) =>
    clauses.map((clause) =>
      typeof clause.text === "string"
        ? clause
        : { ...clause, text: "Valor fijado por el rol legal." },
    );
  const { technical = [], administrative = [] } = data.bases ?? {};

  return applyTenderWrite({ status: "draft", data }, "user", {
    part: "bases",
    value: {
      technical: settle(technical),
      administrative: settle(administrative),
    },
  });
}

function publishRefusal(data: TenderDocument) {
  try {
    checkPublish(
      { status: "draft", data, confirmedAmount: demoTender.budget.available },
      "kai",
      now,
    );
  } catch (error) {
    if (error instanceof Rejected) return error.issues;
  }

  return [];
}

describe("an inherited table with two columns that look like its key", () => {
  const field = (
    id: string,
    label: string,
    type: ScalarField["type"],
  ): ScalarField => ({ id, label, type, required: true });
  const inheriting = (columns: ScalarField[]) =>
    draftBases({
      ...quebradas,
      previous: {
        ...quebradas.previous,
        annexes: [
          {
            id: "anexo-5",
            kind: "other",
            title: "Desglose",
            fields: [
              field("plan", "Plan de trabajo", "text"),
              {
                id: "desglose",
                label: "Desglose por Partida",
                type: "table",
                required: true,
                columns,
              },
            ],
            citation: cite(24, "Anexo N° 5"),
          },
        ],
      },
    });
  const desglose = (drafted: Draft) =>
    drafted.parts.annexes
      .find((annex) => annex.title === "Desglose")
      ?.fields.flatMap((entry) =>
        entry.type === "table" ? entry.columns.map((column) => column.id) : [],
      );

  it("keeps one key column, so «Neto por m²» under the id partida never reaches the bidder", () => {
    const drafted = inheriting([
      field("item", "Ítem", "text"),
      field("partida", "Neto por m²", "text"),
      field("plazo", "Fecha de término", "date"),
    ]);
    const tender = settledLegal(written(drafted));
    const published = publicTender(tender);

    expect(publishIssues(tender, now)).toEqual([]);
    expect(desglose(drafted)).toEqual(["item", "plazo"]);
    expect(
      refusal(() =>
        applyOfferWrite(
          { status: "draft", data: {} },
          published,
          "legal-analyst",
          {
            part: "annexes",
            value: {
              "anexo-5": {
                desglose: [{ item: "p1", partida: "200", plazo: "2027-01-31" }],
              },
            },
          },
        ),
      ),
    ).toEqual([
      {
        path: "annexes.anexo-5.desglose.0.partida",
        message: "El campo partida no existe en el formato publicado.",
      },
    ]);
    expect(submitIssues(completeOffer(published), published)).toEqual([]);
  });

  it("keeps only the first of two key columns beside the dates, so the second cannot hold a price", () => {
    const drafted = inheriting([
      field("partida", "Partida", "text"),
      field("item", "Ítem", "text"),
      field("plazo", "Fecha de término", "date"),
    ]);
    const tender = settledLegal(written(drafted));
    const published = publicTender(tender);

    expect(publishIssues(tender, now)).toEqual([]);
    expect(desglose(drafted)).toEqual(["partida", "plazo"]);
    expect(
      refusal(() =>
        applyOfferWrite(
          { status: "draft", data: {} },
          published,
          "legal-analyst",
          {
            part: "annexes",
            value: {
              "anexo-5": {
                desglose: [
                  { partida: "p1", item: "200 por m²", plazo: "2027-01-31" },
                ],
              },
            },
          },
        ),
      ),
    ).toEqual([
      {
        path: "annexes.anexo-5.desglose.0.item",
        message: "El campo item no existe en el formato publicado.",
      },
    ]);
    expect(submitIssues(completeOffer(published), published)).toEqual([]);
  });

  it("refuses to publish the same table written after drafting, at the column that is not the key", () => {
    const tender = settledLegal(written(draft));
    const annexes = tender.annexes ?? [];
    const data = applyTenderWrite({ status: "draft", data: tender }, "user", {
      part: "annexes",
      value: [
        ...annexes,
        {
          id: "anexo-9",
          title: "Desglose",
          fields: [
            {
              id: "desglose",
              label: "Desglose por Partida",
              type: "table",
              required: true,
              columns: [
                field("item", "Ítem", "text"),
                field("partida", "Neto por m²", "text"),
              ],
            },
          ],
        },
      ],
    });

    expect(publishIssues(tender, now)).toEqual([]);
    expect(publishRefusal(data)).toEqual([
      {
        path: `annexes.${annexes.length}.fields.0.columns.1`,
        message:
          "La columna «Neto por m²» de «Desglose por Partida» en el Anexo «Desglose» puede llevar un precio o una cifra de una Partida, y la oferta económica tiene el único precio de cada Partida.",
      },
    ]);
  });
});

describe("a field that asks a price added after drafting", () => {
  const tender = settledLegal(written(draft));
  const [bidder, ...rest] = tender.annexes ?? [];
  const adding = (added: ScalarField, writer: "user" | "bases-writer") =>
    applyTenderWrite({ status: "draft", data: tender }, writer, {
      part: "annexes",
      value: [{ ...bidder, fields: [...bidder.fields, added] }, ...rest],
    });

  it("refuses to publish a money field p1 asking the unit price of the Partida p1", () => {
    const data = adding(
      {
        id: "p1",
        label: "Precio unitario neto de la Partida p1",
        type: "money",
        required: true,
      },
      "bases-writer",
    );

    expect(publishIssues(tender, now)).toEqual([]);
    expect(publishRefusal(data)).toEqual([
      {
        path: `annexes.0.fields.${bidder.fields.length}`,
        message:
          "El campo «Precio unitario neto de la Partida p1» del Anexo «Identificación del oferente» puede llevar un precio o una cifra de una Partida, y la oferta económica tiene el único precio de cada Partida.",
      },
    ]);
  });

  it("refuses to publish a number field whose id is a Partida's, even with no price in its label", () => {
    const data = adding(
      { id: "p2", label: "Neto por m³", type: "number", required: false },
      "user",
    );

    expect(publishRefusal(data).map((issue) => issue.path)).toEqual([
      `annexes.0.fields.${bidder.fields.length}`,
    ]);
  });

  it("publishes once the field is gone, and Bob prices the Partida only in the economic offer", () => {
    const published = publicTender(tender);

    expect(publishRefusal(tender)).toEqual([]);
    expect(
      refusal(() =>
        applyOfferWrite(
          { status: "draft", data: {} },
          published,
          "legal-analyst",
          { part: "annexes", value: { "anexo-1": { p1: 1200 } } },
        ),
      ),
    ).toEqual([
      {
        path: "annexes.anexo-1.p1",
        message: "El campo p1 no existe en el formato publicado.",
      },
    ]);
    expect(submitIssues(completeOffer(published), published)).toEqual([]);
  });
});

describe("an Anexo whose title asks a price or names a Partida", () => {
  const tender = settledLegal(written(draft));
  const annexes = tender.annexes ?? [];
  const neto: ScalarField = {
    id: "neto",
    label: "Neto por m²",
    type: "number",
    required: true,
  };
  const detalle: ScalarField = {
    id: "detalle",
    label: "Detalle",
    type: "text",
    required: true,
  };
  const priced = "Precio unitario neto de la Partida p1 (CLP)";
  const partida = "Desglose de la Partida p2";
  const inheriting = (kind: "bidder" | "other", title: string) =>
    draftBases({
      ...quebradas,
      previous: {
        ...quebradas.previous,
        annexes: [
          {
            id: "anexo-9",
            kind,
            title,
            fields: [neto, detalle],
            citation: cite(27, "Anexo N° 9"),
          },
        ],
      },
    });
  const adding = (title: string, field: ScalarField) =>
    applyTenderWrite({ status: "draft", data: tender }, "bases-writer", {
      part: "annexes",
      value: [...annexes, { id: "anexo-9", title, fields: [field] }],
    });
  const offering = (published: PublicTender, value: number | string) =>
    applyOfferWrite(
      { status: "draft", data: bobOffer(publicTender(tender)) },
      published,
      "legal-analyst",
      {
        part: "annexes",
        value: {
          ...completeOffer(publicTender(tender)).annexes,
          "anexo-9": { neto: value, detalle: value },
        },
      },
    );

  it("refuses to publish the Neto por m² field of an Anexo titled as the unit price of the Partida p1, so Bob cannot submit 200 beside its unit price", () => {
    const data = adding(priced, neto);

    expect(publishRefusal(tender)).toEqual([]);
    expect(publishRefusal(data)).toEqual([
      {
        path: `annexes.${annexes.length}.fields.0`,
        message:
          "El campo «Neto por m²» del Anexo «" +
          priced +
          "» puede llevar un precio o una cifra de una Partida, y la oferta económica tiene el único precio de cada Partida.",
      },
    ]);
    expect(
      refusal(() => offering(publicTender(tender), 200)).map(
        (issue) => issue.path,
      ),
    ).toEqual(["annexes.anexo-9"]);
    expect(
      submitIssues(bobOffer(publicTender(tender)), publicTender(tender)),
    ).toEqual([]);
  });

  it("refuses to publish a text field of an Anexo titled by the Partida p2, though its own label names nothing", () => {
    expect(publishRefusal(adding(partida, detalle))).toEqual([
      {
        path: `annexes.${annexes.length}.fields.0`,
        message:
          "El campo «Detalle» del Anexo «" +
          partida +
          "» puede llevar un precio o una cifra de una Partida, y la oferta económica tiene el único precio de cada Partida.",
      },
    ]);
  });

  it.each([
    ["carried as its own Anexo", "other", priced],
    ["carried into the bidder form", "bidder", priced],
    ["titled by a Partida and carried as its own Anexo", "other", partida],
  ] as const)(
    "drops every number and text field of an inherited Anexo %s",
    (_, kind, title) => {
      const drafted = written(inheriting(kind, title));
      const fields = (drafted.annexes ?? []).flatMap((annex) =>
        annex.fields.map((field) => field.id),
      );

      expect(fields).not.toContain("neto");
      expect(fields).not.toContain("detalle");
      expect((drafted.annexes ?? []).map((annex) => annex.title)).not.toContain(
        title,
      );
      expect(publishRefusal(settledLegal(drafted))).toEqual([]);
      expect(
        submitIssues(
          bobOffer(publicTender(settledLegal(drafted))),
          publicTender(settledLegal(drafted)),
        ),
      ).toEqual([]);
    },
  );
});

describe("an ordinary Anexo field", () => {
  const tender = settledLegal(written(draft));
  const [bidder, ...rest] = tender.annexes ?? [];
  const asked = (
    id: string,
    label: string,
    type: ScalarField["type"],
  ): ScalarField => ({ id, label, type, required: true });
  const ordinary = [
    asked("plazo", "Plazo de inicio en días corridos", "number"),
    asked("experiencia", "Experiencia comunitaria", "text"),
    asked("rut-jefe", "RUT del jefe de faena", "text"),
    asked("nombre", "Nombre del jefe de faena", "text"),
    asked("cantidad-equipos", "Cantidad de equipos", "number"),
    asked("fecha", "Fecha de inicio", "date"),
  ];
  const adding = (fields: ScalarField[]) =>
    applyTenderWrite({ status: "draft", data: tender }, "bases-writer", {
      part: "annexes",
      value: [{ ...bidder, fields: [...bidder.fields, ...fields] }, ...rest],
    });
  const inherited = (fields: ScalarField[]) =>
    draftBases({
      ...quebradas,
      previous: {
        ...quebradas.previous,
        annexes: [
          {
            id: "anexo-1",
            kind: "bidder",
            title: "Identificación",
            fields,
            citation: cite(20, "Anexo N° 1"),
          },
        ],
      },
    }).parts.annexes[0].fields.map((field) => field.id);
  const submitted = (data: TenderDocument) => {
    const published = publicTender(data);

    return submitIssues(bobOffer(published), published);
  };

  it.each([
    [
      "the community experience, whose label holds unitari",
      "Experiencia comunitaria",
    ],
    ["a valuation, whose label holds valor", "Valoración de la experiencia"],
    [
      "a crew split by shift, whose label holds partida",
      "Dotación repartida por turno",
    ],
  ])(
    "publishes %s, since a price or Partida term counts only as a whole word",
    (_, label) => {
      const field = asked("dato", label, "text");
      const data = adding([field]);

      expect(publishRefusal(data)).toEqual([]);
      expect(publicTender(data).annexes[0].fields.at(-1)).toEqual(field);
      expect(submitted(data)).toEqual([]);
      expect(inherited([field])).toContain("dato");
    },
  );

  it("publishes plazo, experiencia, RUT, nombre, cantidad de equipos and fecha, and Bob fills them", () => {
    const data = adding(ordinary);

    expect(publishRefusal(data)).toEqual([]);
    expect(submitted(data)).toEqual([]);
    expect(inherited(ordinary)).toEqual(
      expect.arrayContaining(ordinary.map((field) => field.id)),
    );
  });
});

describe("a count per Partida in a table keyed by Partida", () => {
  const tender = settledLegal(written(draft));
  const [bidder, ...rest] = tender.annexes ?? [];
  const at = bidder.fields.length;
  const keyed = (
    id: string,
    label: string,
    column: ScalarField,
  ): AnnexField => ({
    id,
    label,
    type: "table",
    required: true,
    columns: [
      { id: "partida", label: "Partida", type: "text", required: true },
      column,
    ],
  });
  const resources = (column: ScalarField) =>
    keyed("recursos", "Recursos por Partida", column);
  const inBidder = (table: AnnexField) => [
    { ...bidder, fields: [...bidder.fields, table] },
    ...rest,
  ];
  const writing = (annexes: NonNullable<TenderDocument["annexes"]>) =>
    applyTenderWrite({ status: "draft", data: tender }, "bases-writer", {
      part: "annexes",
      value: annexes,
    });
  const adding = (column: ScalarField) => writing(inBidder(resources(column)));
  const submitting = (
    data: TenderDocument,
    annex: string,
    table: string,
    row: Record<string, string | number>,
  ) => {
    checkPublish(
      { status: "draft", data, confirmedAmount: demoTender.budget.available },
      "kai",
      now,
    );

    const published = publicTender(data);
    const offer = bobOffer(published);
    const filled = applyOfferWrite(
      { status: "draft", data: offer },
      published,
      "legal-analyst",
      {
        part: "annexes",
        value: {
          ...offer.annexes,
          [annex]: { ...offer.annexes?.[annex], [table]: [row] },
        },
      },
    );

    return {
      rows: filled.annexes?.[annex]?.[table],
      economic: filled.economic?.p1,
      issues: submitIssues(filled, published),
    };
  };
  type Kind = DraftingInput["previous"]["annexes"][number]["kind"];
  const drafting = (kind: Kind, title: string, table: AnnexField) =>
    draftBases({
      ...quebradas,
      previous: {
        ...quebradas.previous,
        annexes: [
          {
            id: "anexo-5",
            kind,
            title,
            fields: [table],
            citation: cite(24, "Anexo N° 5"),
          },
        ],
      },
    });
  const inheriting = (kind: Kind, title: string, table: AnnexField) =>
    settledLegal(written(drafting(kind, title, table)));
  const carried = (kind: Kind, title: string, table: AnnexField) =>
    drafting(kind, title, table)
      .parts.annexes.flatMap((annex) => annex.fields)
      .flatMap((field) =>
        field.type === "table" && field.id === table.id
          ? field.columns.map((entry) => entry.id)
          : [],
      );
  const inherited = (column: ScalarField) =>
    carried("other", "Recursos", resources(column));
  const number = (id: string, label: string): ScalarField => ({
    id,
    label,
    type: "number",
    required: true,
  });
  const figure = (
    path: string,
    column: string,
    table: string,
    annex: string,
  ) => ({
    path,
    message:
      "La columna «" +
      column +
      "» de «" +
      table +
      "» en el Anexo «" +
      annex +
      "» puede llevar un precio o una cifra de una Partida, y la oferta económica tiene el único precio de cada Partida.",
  });

  it.each([
    number("cantidad-equipos", "Cantidad de equipos"),
    number("dias", "Días de faena"),
  ])(
    "publishes the count column %o, and Bob submits it for p1 beside the unit price 5000",
    (column) => {
      const row = { partida: "p1", [column.id]: 2 };

      expect(submitting(adding(column), "anexo-1", "recursos", row)).toEqual({
        rows: [row],
        economic: priced(5000),
        issues: [],
      });
      expect(inherited(column)).toEqual(["partida", column.id]);
    },
  );

  it("refuses to publish a count of unidades de fomento per m², so Bob cannot submit 0.1 UF beside the unit price 5000 of p1", () => {
    const column = number("cantidad", "Cantidad en unidades de fomento por m²");

    expect(
      refusal(() =>
        submitting(adding(column), "anexo-1", "recursos", {
          partida: "p1",
          cantidad: 0.1,
        }),
      ),
    ).toEqual([
      figure(
        `annexes.0.fields.${at}.columns.1`,
        "Cantidad en unidades de fomento por m²",
        "Recursos por Partida",
        bidder.title,
      ),
    ]);
    expect(inherited(column)).toEqual([]);
  });

  const equipos = number("cantidad-equipos", "Cantidad de equipos");
  const annexes = [bidder, ...rest];
  const next = "anexo-" + (annexes.length + 1);
  const beside = (title: string, table: AnnexField) => [
    ...annexes,
    { id: next, title, fields: [table] },
  ];

  it.each([
    {
      where: "a table titled Desglose por Partida (m²)",
      annexes: inBidder(
        keyed("desglose", "Desglose por Partida (m²)", equipos),
      ),
      annex: "anexo-1",
      title: "Desglose",
      table: keyed("desglose", "Desglose por Partida (m²)", equipos),
    },
    {
      where: "a table Desglose in an Anexo titled Desglose por Partida (m²)",
      annexes: beside(
        "Desglose por Partida (m²)",
        keyed("desglose", "Desglose", equipos),
      ),
      annex: next,
      title: "Desglose por Partida (m²)",
      table: keyed("desglose", "Desglose", equipos),
    },
  ])(
    "publishes a Cantidad de equipos column in $where, and Bob submits it for p1 beside the unit price 5000",
    ({ annexes, annex, title, table }) => {
      const row = { partida: "p1", "cantidad-equipos": 2 };

      expect(submitting(writing(annexes), annex, "desglose", row)).toEqual({
        rows: [row],
        economic: priced(5000),
        issues: [],
      });
      expect(carried("other", title, table)).toEqual([
        "partida",
        "cantidad-equipos",
      ]);
      expect(carried("equipment", title, table)).toEqual([
        "partida",
        "cantidad-equipos",
      ]);
    },
  );

  it.each([
    {
      where: "a table titled Desglose por Partida (UF/m²)",
      annexes: inBidder(
        keyed("desglose", "Desglose por Partida (UF/m²)", equipos),
      ),
      annex: "anexo-1",
      issue: figure(
        `annexes.0.fields.${at}.columns.1`,
        "Cantidad de equipos",
        "Desglose por Partida (UF/m²)",
        bidder.title,
      ),
      title: "Desglose",
      table: keyed("desglose", "Desglose por Partida (UF/m²)", equipos),
    },
    {
      where: "a table Desglose in an Anexo titled Desglose por Partida (UF/m²)",
      annexes: beside(
        "Desglose por Partida (UF/m²)",
        keyed("desglose", "Desglose", equipos),
      ),
      annex: next,
      issue: figure(
        `annexes.${annexes.length}.fields.0.columns.1`,
        "Cantidad de equipos",
        "Desglose",
        "Desglose por Partida (UF/m²)",
      ),
      title: "Desglose por Partida (UF/m²)",
      table: keyed("desglose", "Desglose", equipos),
    },
    {
      where: "a table titled Cantidad (en UTM)",
      annexes: inBidder(keyed("desglose", "Cantidad (en UTM)", equipos)),
      annex: "anexo-1",
      issue: figure(
        `annexes.0.fields.${at}.columns.1`,
        "Cantidad de equipos",
        "Cantidad (en UTM)",
        bidder.title,
      ),
      title: "Desglose",
      table: keyed("desglose", "Cantidad (en UTM)", equipos),
    },
  ])(
    "refuses to publish a Cantidad de equipos column in $where, so Bob cannot submit 0.2 beside the unit price 5000 of p1",
    ({ annexes, annex, issue, title, table }) => {
      expect(
        refusal(() =>
          submitting(writing(annexes), annex, "desglose", {
            partida: "p1",
            "cantidad-equipos": 0.2,
          }),
        ),
      ).toEqual([issue]);
      expect(carried("other", title, table)).toEqual([]);
      expect(carried("equipment", title, table)).toEqual([]);
    },
  );

  const holders = [
    { kind: "other", annex: "anexo-5", missing: () => "annexes.anexo-5" },
    {
      kind: "equipment",
      annex: "anexo-3",
      missing: (table: string) => "annexes.anexo-3." + table,
    },
  ] as const;

  it.each([
    {
      title: "Desglose por Partida",
      column: number("cantidad", "Cantidad a pagar por m² (IVA incluido)"),
    },
    {
      title: "Desglose por Partida (IVA incluido)",
      column: number("cantidad", "Cantidad"),
    },
    {
      title: "Desglose por Partida",
      column: number("cantidad", "Cantidad por m²"),
    },
    {
      title: "Desglose por Partida",
      column: number("cantidad", "Cantidad (m²)"),
    },
    {
      title: "Desglose por Partida",
      column: number("cantidad", "Monto por Partida"),
    },
  ])(
    "refuses the column «$column.label» in a table «$title», by edit and by inheritance, so Bob cannot submit 7000 for p1 beside the unit price 5000",
    ({ title, column }) => {
      const table = keyed("desglose", title, column);
      const row = { partida: "p1", cantidad: 7000 };

      expect(
        refusal(() =>
          submitting(writing(inBidder(table)), "anexo-1", "desglose", row),
        ),
      ).toEqual([
        figure(
          `annexes.0.fields.${at}.columns.1`,
          column.label,
          title,
          bidder.title,
        ),
      ]);

      for (const { kind, annex, missing } of holders) {
        const data = inheriting(kind, "Desglose", table);
        const published = publicTender(data);

        expect(
          refusal(() => submitting(data, annex, "desglose", row)).map(
            (issue) => issue.path,
          ),
        ).toEqual([missing("desglose")]);
        expect(submitIssues(bobOffer(published), published)).toEqual([]);
      }
    },
  );

  it.each([
    number("cantidad-equipos", "Cantidad de equipos"),
    number(
      "numero-de-trabajadores-por-turno",
      "Número de trabajadores por turno",
    ),
    number("dias-faena", "Días de faena"),
    number("horas-maquinaria-dia", "Horas de maquinaria por día"),
    number("numero-visitas", "Nº de visitas"),
  ])(
    "publishes the count column «$label» in a table «Desglose por Partida», by edit and by inheritance, and Bob submits it for p1 beside the unit price 5000",
    (column) => {
      const table = keyed("desglose", "Desglose por Partida", column);
      const row = { partida: "p1", [column.id]: 2 };
      const accepted = {
        rows: [row],
        economic: priced(5000),
        issues: [],
      };

      expect(
        submitting(writing(inBidder(table)), "anexo-1", "desglose", row),
      ).toEqual(accepted);

      for (const { kind, annex } of holders)
        expect(
          submitting(
            inheriting(kind, "Desglose", table),
            annex,
            "desglose",
            row,
          ),
        ).toEqual(accepted);
    },
  );

  const forbidden = { partida: "p1", "cantidad-equipos": 7000 };
  const headed = ({
    edited,
    annex,
    issue,
    anexo,
    table,
  }: {
    edited: NonNullable<TenderDocument["annexes"]>;
    annex: string;
    issue: { path: string; message: string };
    anexo: string;
    table: AnnexField;
  }) => {
    expect(
      refusal(() => submitting(writing(edited), annex, table.id, forbidden)),
    ).toEqual([issue]);

    for (const { kind, annex: holder, missing } of holders) {
      const data = inheriting(kind, anexo, table);
      const published = publicTender(data);

      expect(
        refusal(() => submitting(data, holder, table.id, forbidden)).map(
          (entry) => entry.path,
        ),
      ).toEqual([missing(table.id)]);
      expect(submitIssues(bobOffer(published), published)).toEqual([]);
    }
  };

  it.each([
    { id: "desglose", title: "Desglose por Partida (IVA incluido)" },
    { id: "desglose", title: "Desglose por Partida (I.V.A. incluido)" },
    { id: "desglose", title: "Cantidades a pagar por Partida" },
    { id: "desglose", title: "Pago por Partida" },
    { id: "desglose", title: "Desglose por Partida, impuesto incluido" },
    { id: "pagos", title: "Desglose por Partida" },
  ])(
    "refuses a Cantidad de equipos column in a table $id titled «$title», by edit and by inheritance, so Bob cannot submit 7000 for p1 beside the unit price 5000",
    ({ id, title }) => {
      const table = keyed(id, title, equipos);

      headed({
        edited: inBidder(table),
        annex: "anexo-1",
        issue: figure(
          `annexes.0.fields.${at}.columns.1`,
          "Cantidad de equipos",
          title,
          bidder.title,
        ),
        anexo: "Desglose",
        table,
      });
    },
  );

  it.each(["Desglose por Partida (IVA incluido)", "Pagos por Partida"])(
    "refuses a Cantidad de equipos column in a table Desglose of an Anexo titled «%s», by edit and by inheritance, so Bob cannot submit 7000 for p1 beside the unit price 5000",
    (anexo) => {
      const table = keyed("desglose", "Desglose", equipos);

      headed({
        edited: beside(anexo, table),
        annex: next,
        issue: figure(
          `annexes.${annexes.length}.fields.0.columns.1`,
          "Cantidad de equipos",
          "Desglose",
          anexo,
        ),
        anexo,
        table,
      });
    },
  );

  it("publishes a numeric Cantidad de equipos column in a Recursos por Partida table, and Bob fills it per Partida", () => {
    const column = number("cantidad-equipos", "Cantidad de equipos");
    const data = adding(column);
    const published = publicTender(data);
    const offer = bobOffer(published);

    expect(publishRefusal(data)).toEqual([]);
    expect(published.annexes[0].fields[at]).toEqual(resources(column));
    expect(
      applyOfferWrite(
        { status: "draft", data: offer },
        published,
        "legal-analyst",
        {
          part: "annexes",
          value: {
            ...offer.annexes,
            "anexo-1": {
              ...offer.annexes?.["anexo-1"],
              recursos: [
                { partida: "p1", "cantidad-equipos": 2 },
                { partida: "p2", "cantidad-equipos": 1 },
              ],
            },
          },
        },
      ).annexes?.["anexo-1"]?.recursos,
    ).toHaveLength(2);
    expect(submitIssues(offer, published)).toEqual([]);
    expect(inherited(column)).toEqual(["partida", "cantidad-equipos"]);
  });

  it.each([
    number("dias", "Días de faena"),
    number("numero-cuadrillas", "N° de cuadrillas"),
    number("numero-equipos", "Nº de equipos"),
    number("numero-personas", "Número de personas"),
    number("horas-trabajadores", "Horas de trabajadores"),
  ])("publishes the count column %o", (column) => {
    expect(publishRefusal(adding(column))).toEqual([]);
    expect(inherited(column)).toContain(column.id);
  });

  it.each([
    number("personas", "Personas asignadas"),
    number("horas", "Horas hombre"),
    number("equipos", "Cantidad de equipos"),
    number("cantidad-a-pagar", "Cantidad de equipos"),
  ])(
    "refuses the count column %o, whose id or label the count grammar does not hold, until it is renamed",
    (column) => {
      expect(publishRefusal(adding(column)).map((issue) => issue.path)).toEqual(
        [`annexes.0.fields.${at}.columns.1`],
      );
      expect(inherited(column)).not.toContain(column.id);
    },
  );

  it.each([
    [
      "an amount",
      { ...number("equipos", "Cantidad de equipos"), type: "money" },
    ],
    ["a price-named count", number("cantidad", "Cantidad por precio unitario")],
    ["a rate per day", number("dias", "Neto por día")],
    ["a count id labelled as a rate", number("cantidad", "Neto por m²")],
    [
      "a text count",
      { ...number("equipos", "Cantidad de equipos"), type: "text" },
    ],
  ] as const)("still refuses %s", (_, column) => {
    expect(publishRefusal(adding(column)).map((issue) => issue.path)).toEqual([
      `annexes.0.fields.${at}.columns.1`,
    ]);
    expect(inherited(column)).not.toContain(column.id);
  });

  it("refuses to publish a Cantidad de USD por m² column, so Bob cannot submit 200 USD beside the unit price of p1", () => {
    const column = number("cantidad-usd", "Cantidad de USD por m²");
    const published = publicTender(tender);
    const offer = bobOffer(published);

    expect(publishRefusal(adding(column))).toEqual([
      {
        path: `annexes.0.fields.${at}.columns.1`,
        message:
          "La columna «Cantidad de USD por m²» de «Recursos por Partida» en el Anexo «" +
          bidder.title +
          "» puede llevar un precio o una cifra de una Partida, y la oferta económica tiene el único precio de cada Partida.",
      },
    ]);
    expect(
      refusal(() =>
        applyOfferWrite(
          { status: "draft", data: offer },
          published,
          "legal-analyst",
          {
            part: "annexes",
            value: {
              ...offer.annexes,
              "anexo-1": {
                ...offer.annexes?.["anexo-1"],
                recursos: [{ partida: "p1", "cantidad-usd": 200 }],
              },
            },
          },
        ),
      ).map((issue) => issue.path),
    ).toEqual(["annexes.anexo-1.recursos"]);
    expect(offer.economic?.p1).toEqual(priced(5000));
    expect(submitIssues(offer, published)).toEqual([]);
    expect(inherited(column)).not.toContain(column.id);
  });

  it.each([
    number("cantidad", "Cantidad de pesos por m²"),
    number("cantidad", "Cantidad (UF)"),
    number("cantidad-clp", "Cantidad por m²"),
    number("cantidad", "Cantidad de US$ por m²"),
    number("cantidad", "Cantidad de € por m²"),
    number("cantidad", "Cantidad de dólares por m²"),
    number("cantidad", "Cantidad neta por m²"),
    number("horas-eur", "Horas por m²"),
    number("cantidad", "Cantidad en Unidades de Fomento"),
    number("cantidad", "Cantidad en unidad tributaria mensual por m²"),
    number("cantidad", "Cantidad en unidades tributarias anuales"),
    number("cantidad", "Cantidad en unidades de valor por m²"),
    number("cantidad", "Cantidad (U.F.) por m²"),
    number("cantidad-uta", "Cantidad por m²"),
    number("cantidad", "Cantidad en moneda nacional por m²"),
  ])(
    "refuses the count column %o, which names a currency or a monetary rate",
    (column) => {
      expect(publishRefusal(adding(column)).map((issue) => issue.path)).toEqual(
        [`annexes.0.fields.${at}.columns.1`],
      );
      expect(inherited(column)).not.toContain(column.id);
    },
  );
});

describe("an Anexo written in either Unicode form", () => {
  const tender = settledLegal(written(draft));
  const annexes = tender.annexes ?? [];
  const [bidder, ...rest] = annexes;
  const at = bidder.fields.length;
  const forms = ["NFC", "NFD"] as const;
  const quoted = "Cotización neta por m² del Ítem 1".normalize("NFC");
  const asked = (
    id: string,
    label: string,
    type: ScalarField["type"],
  ): ScalarField => ({ id, label, type, required: true });
  const neto = asked("neto", "Neto por m²", "number");
  const detalle = asked("detalle", "Detalle", "text");
  const titled = (title: string, field: ScalarField) =>
    applyTenderWrite({ status: "draft", data: tender }, "bases-writer", {
      part: "annexes",
      value: [...annexes, { id: "anexo-9", title, fields: [field] }],
    });
  const asking = (field: ScalarField) =>
    applyTenderWrite({ status: "draft", data: tender }, "bases-writer", {
      part: "annexes",
      value: [{ ...bidder, fields: [...bidder.fields, field] }, ...rest],
    });
  const previous = (title: string, fields: ScalarField[]): DraftingInput => ({
    ...quebradas,
    previous: {
      ...quebradas.previous,
      annexes: [
        {
          id: "anexo-9",
          kind: "other",
          title,
          fields,
          citation: cite(27, "Anexo N° 9"),
        },
      ],
    },
  });
  const inherited = (title: string, fields: ScalarField[]) =>
    draftBases(previous(title, fields)).parts.annexes.flatMap((annex) =>
      annex.fields.map((field) => field.id),
    );

  it.each(forms)(
    "refuses to publish the Neto por m² field of an Anexo titled «Cotización neta por m² del Ítem 1» in %s, so Bob cannot submit 200 beside the unit price of p1",
    (form) => {
      const data = titled(quoted.normalize(form), neto);
      const published = publicTender(tender);
      const offer = bobOffer(published);

      expect(data.annexes?.at(-1)?.title).toBe(quoted);
      expect(publishRefusal(data)).toEqual([
        {
          path: `annexes.${annexes.length}.fields.0`,
          message:
            "El campo «Neto por m²» del Anexo «" +
            quoted +
            "» puede llevar un precio o una cifra de una Partida, y la oferta económica tiene el único precio de cada Partida.",
        },
      ]);
      expect(
        refusal(() =>
          applyOfferWrite(
            { status: "draft", data: offer },
            published,
            "legal-analyst",
            {
              part: "annexes",
              value: { ...offer.annexes, "anexo-9": { neto: 200 } },
            },
          ),
        ).map((issue) => issue.path),
      ).toEqual(["annexes.anexo-9"]);
      expect(offer.economic?.p1).toEqual(priced(5000));
      expect(submitIssues(offer, published)).toEqual([]);
      expect(inherited(quoted.normalize(form), [neto, detalle])).not.toContain(
        "neto",
      );
    },
  );

  it.each(forms)(
    "refuses to publish a field labelled with a price or an ítem in %s, and the drafting drops it",
    (form) => {
      const priced = asked(
        "dato",
        "Cotización por m²".normalize(form),
        "number",
      );
      const item = asked("detalle", "Ítem".normalize(form), "text");
      const drafted = inherited("Datos", [
        priced,
        item,
        asked("rut", "RUT", "text"),
      ]);

      expect(publishRefusal(asking(priced)).map((issue) => issue.path)).toEqual(
        [`annexes.0.fields.${at}`],
      );
      expect(publishRefusal(asking(item)).map((issue) => issue.path)).toEqual([
        `annexes.0.fields.${at}`,
      ]);
      expect(drafted).toContain("rut");
      expect(drafted).not.toContain("dato");
      expect(drafted).not.toContain("detalle");
    },
  );

  it.each(forms)(
    "refuses an id «cotización» in %s at the schema, and the drafting drops it when its input skips the schema",
    (form) => {
      const field = asked("cotización".normalize(form), "Dato", "number");
      const drafted = inherited("Datos", [field, detalle]);

      expect(refusal(() => asking(field)).map((issue) => issue.path)).toEqual([
        `annexes.0.fields.${at}.id`,
      ]);
      expect(drafted).toContain("detalle");
      expect(drafted).not.toContain(field.id);
    },
  );

  it("stores, publishes and drafts in NFC an Anexo written in NFD", () => {
    const title = "Certificación de visita".normalize("NFC");
    const label = "Descripción del recorrido".normalize("NFC");
    const field = asked("recorrido", label.normalize("NFD"), "text");
    const data = titled(title.normalize("NFD"), field);
    const drafted = draftBases(
      draftingInput.parse(previous(title.normalize("NFD"), [field])),
    ).parts.annexes.find(
      (annex) =>
        annex.id !== "anexo-1" &&
        annex.fields.some((entry) => entry.id === "recorrido"),
    );

    expect(data.annexes?.at(-1)?.title).toBe(title);
    expect(data.annexes?.at(-1)?.fields[0].label).toBe(label);
    expect(publicTender(data).annexes.at(-1)?.title).toBe(title);
    expect(drafted?.title).toBe(title);
    expect(drafted?.fields[0].label).toBe(label);
  });
});

type Bases = NonNullable<TenderDocument["bases"]>;

function confirmed(data: TenderDocument): TenderDocument {
  const confirm = (clauses: Bases["technical"]) =>
    clauses.map((clause) =>
      clause.origin.kind !== "regulation" && clause.origin.stated
        ? {
            ...clause,
            origin: {
              ...clause.origin,
              stated: { ...clause.origin.stated, confirmed: true as const },
            },
          }
        : clause,
    );
  const { technical = [], administrative = [] } = data.bases ?? {};

  return applyTenderWrite({ status: "draft", data }, "user", {
    part: "bases",
    value: {
      technical: confirm(technical),
      administrative: confirm(administrative),
    },
  });
}

const operativeWords = ({ technical, administrative }: Bases) =>
  [...technical, ...administrative]
    .flatMap((clause) => [
      clause.title,
      typeof clause.text === "string" ? clause.text : "",
    ])
    .join("\n");

describe("a clause on a term the tender holds as structured data", () => {
  const requiring = (
    subject: DraftingInput["requirement"]["clauses"][number]["subject"],
    title: string,
    text: string,
  ): DraftingInput => ({
    ...quebradas,
    requirement: {
      ...quebradas.requirement,
      clauses: [...quebradas.requirement.clauses, { subject, title, text }],
    },
  });
  const carrying = (
    subject: PreviousClause["subject"],
    title: string,
    text: string,
  ) =>
    withPrevious({
      id: "ba-20",
      subject,
      title,
      text,
      citation: cite(9, title),
    });
  const cases = [
    [
      "the Requerimiento's unit of a Partida",
      requiring("items", "Unidad de medida", "La Partida p1 se mide en m2."),
      "technical",
      "Partidas",
      "requester",
      "m2",
    ],
    [
      "a carried closing date",
      carrying(
        "schedule",
        "Cierre de ofertas",
        "Las ofertas se reciben hasta el 22 de enero de 2027.",
      ),
      "administrative",
      "Cronograma",
      "procurement",
      "22 de enero",
    ],
    [
      "the Requerimiento's contract term",
      requiring(
        "contract-term",
        "Duración del servicio",
        "El contrato dura 18 meses.",
      ),
      "administrative",
      "Plazo del contrato",
      "requester",
      "18 meses",
    ],
    [
      "a carried available budget",
      carrying(
        "budget",
        "Presupuesto",
        "El presupuesto disponible es de $520.000.000, impuestos incluidos.",
      ),
      "administrative",
      "Presupuesto disponible",
      "finance",
      "520.000.000",
    ],
    [
      "a carried contract term stated in its title",
      carrying(
        "contract-term",
        "Plazo de 18 meses",
        "El servicio se presta durante el plazo indicado.",
      ),
      "administrative",
      "Plazo del contrato",
      "requester",
      "18 meses",
    ],
  ] as const;

  it.each(cases)(
    "publishes no value of %s and keeps its wording as provenance for its owner to confirm",
    (_, input, part, title, owner, value) => {
      const { bases } = draftBases(input).parts;
      const clause = bases[part].find((entry) => entry.title === title);
      const source = [
        ...input.requirement.clauses,
        ...input.previous.clauses,
      ].find((entry) => (entry.title + entry.text).includes(value));

      expect(operativeWords(bases)).not.toContain(value);
      expect(clause?.origin).toMatchObject({
        stated: {
          title: source?.title,
          text: source?.text,
          confirmed: {
            pending: {
              role: owner,
              reason: expect.stringContaining("«" + source?.text + "»"),
            },
          },
        },
      });
    },
  );

  it.each(cases)(
    "blocks publishing on the owner of %s until it confirms the structured value, which alone publishes",
    (_, input, part, title, owner, value) => {
      const tender = settledLegal(written(draftBases(input)));
      const index = (tender.bases?.[part] ?? []).findIndex(
        (entry) => entry.title === title,
      );

      expect(publishRefusal(tender)).toEqual([
        {
          path: `bases.${part}.${index}.origin.stated.confirmed`,
          message: "Dato pendiente: " + owner + ".",
        },
      ]);

      const published = publicTender(confirmed(tender));

      expect(publishRefusal(confirmed(tender))).toEqual([]);
      expect(operativeWords(published.bases)).not.toContain(value);
      expect(submitIssues(completeOffer(published), published)).toEqual([]);
    },
  );

  it("publishes the unit the person writes after drafting, never the m2 the Requerimiento stated", () => {
    const tender = settledLegal(
      written(
        draftBases(
          requiring(
            "items",
            "Unidad de medida",
            "La Partida p1 se mide en m2.",
          ),
        ),
      ),
    );
    const [first, ...rest] = tender.items ?? [];
    const data = applyTenderWrite({ status: "draft", data: tender }, "user", {
      part: "items",
      value: [{ ...first, unit: "ha" }, ...rest],
    });
    const published = publicTender(confirmed(data));

    expect(published.items[0].unit).toBe("ha");
    expect(operativeWords(published.bases)).not.toMatch(/\bm2\b/);
    expect(
      published.bases.technical.filter((clause) => clause.title === "Partidas"),
    ).toHaveLength(1);
  });
});

function bobOffer(published: PublicTender): OfferDocument {
  const offer = completeOffer(published);
  const writes = [
    ["legal-analyst", { part: "annexes", value: offer.annexes ?? {} }],
    ["technical-analyst", { part: "technical", value: offer.technical ?? {} }],
    ["technical-analyst", { part: "apu", value: offer.apu ?? {} }],
    ["financial-analyst", { part: "economic", value: offer.economic ?? {} }],
  ] as const;

  return writes.reduce<OfferDocument>(
    (data, [writer, write]) =>
      applyOfferWrite({ status: "draft", data }, published, writer, write),
    {},
  );
}

describe("a referral clause the bases-writer rewrites after drafting", () => {
  const tender = confirmed(
    settledLegal(
      written(
        draftBases(
          withPrevious({
            id: "ba-20",
            subject: "schedule",
            title: "Cierre de ofertas",
            text: "Las ofertas se reciben hasta el 22 de enero de 2027.",
            citation: cite(9, "Cierre de ofertas"),
          }),
        ),
      ),
    ),
  );
  const { technical: works = [], administrative: terms = [] } =
    tender.bases ?? {};
  const schedule = terms.findIndex((clause) => clause.title === "Cronograma");
  const partidas = works.findIndex((clause) => clause.title === "Partidas");
  const rewriting = (
    part: "technical" | "administrative",
    at: number,
    change: (clause: Bases["technical"][number]) => Bases["technical"][number],
  ) =>
    applyTenderWrite({ status: "draft", data: tender }, "bases-writer", {
      part: "bases",
      value: {
        technical: works,
        administrative: terms,
        [part]: (part === "technical" ? works : terms).map((clause, index) =>
          index === at ? change(clause) : clause,
        ),
      },
    });
  const derived = {
    schedule:
      "Los plazos y las fechas de esta Licitación son los que fija su cronograma.",
    items:
      "Cada Partida se ejecuta según la descripción y las especificaciones, y se mide en la unidad, indicadas para ella en el listado de Partidas de esta Licitación.",
  };

  it("refuses the closing date written back into the Cronograma clause, and publishes only the wording its reference derives", () => {
    const data = rewriting("administrative", schedule, (clause) => ({
      ...clause,
      text: "Las ofertas se reciben hasta el 22 de enero de 2027.",
    }));
    const published = publicTender(data);

    expect(publishRefusal(tender)).toEqual([]);
    expect(publishRefusal(data)).toEqual([
      {
        path: `bases.administrative.${schedule}.text`,
        message:
          "La cláusula «Cronograma» remite a un dato de la Licitación y publica el texto «" +
          derived.schedule +
          "», no el que guarda.",
      },
    ]);
    expect(published.bases.administrative[schedule]).toMatchObject({
      refersTo: "schedule",
      title: "Cronograma",
      text: derived.schedule,
    });
    expect(operativeWords(published.bases)).not.toContain("22 de enero");
    expect(published.schedule.closing).toBe("2027-01-20T15:00:00-03:00");
    expect(submitIssues(bobOffer(publicTender(tender)), published)).toEqual([]);
  });

  it("refuses a unit written back into the Partidas clause, which has no provenance", () => {
    const data = rewriting("technical", partidas, (clause) => ({
      ...clause,
      text: "La Partida p1 se mide en m2.",
    }));

    expect(works[partidas]).toMatchObject({ refersTo: "items" });
    expect(publishRefusal(data)).toEqual([
      {
        path: `bases.technical.${partidas}.text`,
        message:
          "La cláusula «Partidas» remite a un dato de la Licitación y publica el texto «" +
          derived.items +
          "», no el que guarda.",
      },
    ]);
    expect(operativeWords(publicTender(data).bases)).not.toMatch(/\bm2\b/);
  });

  it("refuses a date written into the title of the Cronograma clause, and publishes its derived title", () => {
    const data = rewriting("administrative", schedule, (clause) => ({
      ...clause,
      title: "Cierre el 22 de enero de 2027",
    }));

    expect(publishRefusal(data)).toEqual([
      {
        path: `bases.administrative.${schedule}.title`,
        message:
          "La cláusula «Cierre el 22 de enero de 2027» remite a un dato de la Licitación y publica el título «Cronograma», no el que guarda.",
      },
    ]);
    expect(publicTender(data).bases.administrative[schedule].title).toBe(
      "Cronograma",
    );
  });

  it("refuses the closing date in a clause that drops its reference but keeps the provenance of a referral", () => {
    const data = rewriting("administrative", schedule, (clause) => ({
      id: clause.id,
      title: clause.title,
      text: "Las ofertas se reciben hasta el 22 de enero de 2027.",
      origin: clause.origin,
    }));

    expect(publishRefusal(data)).toEqual([
      {
        path: `bases.administrative.${schedule}.refersTo`,
        message:
          "La cláusula «Cronograma» guarda la redacción de una fuente como procedencia y no dice a qué dato de la Licitación remite.",
      },
    ]);
  });
});

describe("a rubric formula after the person retypes a place it scores", () => {
  const tender = settledLegal(written(draft));
  const index = (tender.criteria?.items ?? []).findIndex(
    (item) => item.id === "c-technical",
  );
  const [machinery, ...annexes] = (tender.annexes ?? []).toReversed();
  const sourcedBy = (data: TenderDocument, sources: PlaceRef[] | undefined) =>
    applyTenderWrite({ status: "draft", data }, "user", {
      part: "criteria",
      value: {
        ...(data.criteria ?? { items: [] }),
        items: (data.criteria?.items ?? []).map((item) =>
          item.id === "c-technical" ? { ...item, sources } : item,
        ),
      },
    });
  const withField = applyTenderWrite(
    {
      status: "draft",
      data: applyTenderWrite({ status: "draft", data: tender }, "user", {
        part: "technicalOffer",
        value: (tender.technicalOffer ?? []).filter(
          (section) => section.id !== "metodologia",
        ),
      }),
    },
    "user",
    {
      part: "annexes",
      value: [
        ...annexes.toReversed(),
        {
          ...machinery,
          fields: [
            ...machinery.fields,
            {
              id: "metodologia",
              label: "Metodología resumida",
              type: "text",
              required: false,
            },
          ],
        },
      ],
    },
  );
  const formulaNames = (places: string) => ({
    path: `criteria.items.${index}.formula`,
    message:
      "El Criterio «Propuesta técnica» nombra en su fórmula " +
      places +
      ", que no lista con ese tipo en sus fuentes.",
  });

  it("refuses to publish a formula that still names the section «metodologia» once its source is retyped as the Anexo field that now has that id", () => {
    const data = sourcedBy(withField, [
      { kind: "annex-field", id: "maquinaria" },
      { kind: "annex-field", id: "metodologia" },
      { kind: "technical-section", id: "seguridad" },
    ]);

    expect(publishRefusal(tender)).toEqual([]);
    expect(publicTender(data).criteria.items.at(index)?.formula).toEqual(
      expect.stringContaining("la sección «metodologia» de la oferta técnica"),
    );
    expect(publishRefusal(data)).toEqual([
      formulaNames("la sección «metodologia» de la oferta técnica"),
    ]);
    expect(
      submitIssues(bobOffer(publicTender(tender)), publicTender(tender)),
    ).toEqual([]);
  });

  it("refuses to publish a formula the person edits to name an Anexo its sources do not list", () => {
    const data = applyTenderWrite({ status: "draft", data: tender }, "user", {
      part: "criteria",
      value: {
        ...(tender.criteria ?? { items: [] }),
        items: (tender.criteria?.items ?? []).map((item) =>
          item.id === "c-technical"
            ? {
                ...item,
                formula:
                  item.formula +
                  " Certificación: 10 puntos si el Anexo «anexo-2» acredita la certificación, y 0 puntos si no.",
              }
            : item,
        ),
      },
    });

    expect(publishRefusal(data)).toEqual([formulaNames("el Anexo «anexo-2»")]);
  });

  it("refuses to publish a formula that names places once the person removes its sources field", () => {
    expect(publishRefusal(sourcedBy(tender, undefined))).toEqual([
      formulaNames(
        "el campo «maquinaria» de los Anexos, la sección «metodologia» de la oferta técnica y la sección «seguridad» de la oferta técnica",
      ),
    ]);
  });
});

describe("the places a rubric scores, bound to their kind", () => {
  const tender = settledLegal(written(draft));
  const index = (tender.criteria?.items ?? []).findIndex(
    (item) => item.id === "c-technical",
  );
  const technical = tender.criteria?.items.at(index);
  const sourcedBy = (sources: NonNullable<typeof technical>["sources"]) =>
    applyTenderWrite({ status: "draft", data: tender }, "user", {
      part: "criteria",
      value: {
        ...(tender.criteria ?? { items: [] }),
        items: (tender.criteria?.items ?? []).map((item) =>
          item.id === "c-technical" ? { ...item, sources } : item,
        ),
      },
    });

  it("refuses to publish once the section the formula names is gone, though an Anexo field now has its id", () => {
    const [machinery, ...annexes] = (tender.annexes ?? []).toReversed();
    const withoutSection = applyTenderWrite(
      { status: "draft", data: tender },
      "user",
      {
        part: "technicalOffer",
        value: (tender.technicalOffer ?? []).filter(
          (section) => section.id !== "metodologia",
        ),
      },
    );
    const data = applyTenderWrite(
      { status: "draft", data: withoutSection },
      "user",
      {
        part: "annexes",
        value: [
          ...annexes.toReversed(),
          {
            ...machinery,
            fields: [
              ...machinery.fields,
              {
                id: "metodologia",
                label: "Metodología resumida",
                type: "text",
                required: false,
              },
            ],
          },
        ],
      },
    );

    expect(technical?.formula).toEqual(
      expect.stringContaining("la sección «metodologia» de la oferta técnica"),
    );
    expect(publishRefusal(tender)).toEqual([]);
    expect(publishRefusal(data)).toEqual([
      {
        path: `criteria.items.${index}.sources.1`,
        message:
          "El Criterio «Propuesta técnica» toma evidencia de la sección «metodologia» de la oferta técnica, que la Licitación no tiene.",
      },
    ]);
  });

  it("refuses to publish a rubric formula whose sources list is empty", () => {
    expect(publishRefusal(sourcedBy([]))).toEqual([
      {
        path: `criteria.items.${index}.sources`,
        message:
          "El Criterio «Propuesta técnica» no nombra ningún lugar donde la oferta acredite su evidencia.",
      },
    ]);
  });

  it("parses legacy sources written as bare ids but refuses to publish a formula that scores them", () => {
    const legacy = ["maquinaria", "metodologia"];

    expect(
      tenderWrite.safeParse({
        part: "criteria",
        value: {
          ...tender.criteria,
          items: (tender.criteria?.items ?? []).map((item) =>
            item.id === "c-technical" ? { ...item, sources: legacy } : item,
          ),
        },
      }).success,
    ).toBe(true);
    expect(publishRefusal(sourcedBy(legacy))).toEqual([
      ...legacy.map((id, position) => ({
        path: `criteria.items.${index}.sources.${position}`,
        message:
          "El Criterio «Propuesta técnica» toma evidencia de «" +
          id +
          "» sin decir si es un campo de Anexo, un Anexo o una sección de la oferta técnica.",
      })),
      {
        path: `criteria.items.${index}.formula`,
        message:
          "El Criterio «Propuesta técnica» nombra en su fórmula el campo «maquinaria» de los Anexos, la sección «metodologia» de la oferta técnica y la sección «seguridad» de la oferta técnica, que no lista con ese tipo en sus fuentes.",
      },
    ]);
  });

  it("publishes typed places that each resolve once within their kind, and Bob fills them", () => {
    const published = publicTender(tender);

    expect(published.criteria.items.at(index)?.sources).toEqual(
      technical?.sources,
    );
    expect(submitIssues(completeOffer(published), published)).toEqual([]);
  });
});
