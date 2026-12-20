import type { Issue } from "./rules";
import type { StructuredRef, TenderDocument } from "./schema";

type Bases = NonNullable<TenderDocument["bases"]>;

type Clause = Bases["technical"][number];

export const referralWording = {
  items: {
    title: "Partidas",
    text: "Cada Partida se ejecuta según la descripción y las especificaciones, y se mide en la unidad, indicadas para ella en el listado de Partidas de esta Licitación.",
  },
  schedule: {
    title: "Cronograma",
    text: "Los plazos y las fechas de esta Licitación son los que fija su cronograma.",
  },
  "general.contract.durationMonths": {
    title: "Plazo del contrato",
    text: "El contrato dura el plazo que fijan los datos generales de esta Licitación.",
  },
  "budget.available": {
    title: "Presupuesto disponible",
    text: "El presupuesto disponible es el que publica esta Licitación.",
  },
} as const satisfies Record<StructuredRef, { title: string; text: string }>;

function derived(clause: Clause): Clause {
  if (clause.refersTo === undefined) return clause;

  const { title, text } = referralWording[clause.refersTo];

  return { ...clause, title, text };
}

export const referred = (bases: Bases): Bases => ({
  technical: bases.technical.map(derived),
  administrative: bases.administrative.map(derived),
});

function clauseIssues(clause: Clause, path: string): Issue[] {
  if (clause.refersTo === undefined)
    return clause.origin.kind !== "regulation" && clause.origin.stated
      ? [
          {
            path: path + ".refersTo",
            message:
              "La cláusula «" +
              clause.title +
              "» guarda la redacción de una fuente como procedencia y no dice a qué dato de la Licitación remite.",
          },
        ]
      : [];

  const { title, text } = referralWording[clause.refersTo];
  const publishes = (what: string, wording: string) =>
    "La cláusula «" +
    clause.title +
    "» remite a un dato de la Licitación y publica " +
    what +
    " «" +
    wording +
    "», no el que guarda.";

  return [
    ...(clause.title === title
      ? []
      : [{ path: path + ".title", message: publishes("el título", title) }]),
    ...(clause.text === text
      ? []
      : [{ path: path + ".text", message: publishes("el texto", text) }]),
  ];
}

export function referralIssues({ bases }: TenderDocument): Issue[] {
  if (!bases) return [];

  return (["technical", "administrative"] as const).flatMap((part) =>
    bases[part].flatMap((clause, index) =>
      clauseIssues(clause, "bases." + part + "." + index),
    ),
  );
}
