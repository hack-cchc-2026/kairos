import { namesMoney, unaccented } from "./currency";
import type { Issue } from "./rules";
import type { AnnexField, ScalarField, TenderDocument } from "./schema";

type Table = Extract<AnnexField, { type: "table" }>;

type Named = { id: string; label: string };

type Figure = { field: number; column?: number };

type Screened = { kept: AnnexField[]; figures: Figure[] };

const priceWord =
  /(?<![\p{L}\p{N}])(?:precios?|tarifas?|cotizaci(?:ón|on|ones)|valor(?:es|izaci(?:ón|on|ones))?|costos?|montos?|importes?|unitari[oa]s?|clp|pesos)(?![\p{L}\p{N}])|\$/iu;

const partidaWord =
  /(?<![\p{L}\p{N}])(?:partidas?|[íi]tems?)(?![\p{L}\p{N}])/iu;

const keyName =
  /^\W*(?:n[°o.]?\s*(?:de\s+)?(?:la\s+)?)?(?:partida|[íi]tem)\W*$/i;

const counters = ["cantidad", "numero", "nro", "n°", "no"];

const tallies = ["horas", "dias", "jornadas", "turnos", "meses", "semanas"];

const resources = [
  "equipos?",
  "maquinas?",
  "maquinarias?",
  "vehiculos?",
  "camion(?:es)?",
  "personas?",
  "trabajador(?:es)?",
  "operarios?",
  "profesional(?:es)?",
  "tecnicos?",
  "cuadrillas?",
  "turnos?",
  "unidad(?:es)?",
  "jornadas?",
  "faenas?",
  "visitas?",
  "inspeccion(?:es)?",
  "ensayos?",
  "muestras?",
];

const activities = [...resources, "trabajo", "obra", "operacion", "mantencion"];

const periods = ["dia", "semana", "mes", "turno", "jornada"];

const oneOf = (words: string[]) => "(?:" + words.join("|") + ")";

const edge = String.raw`[\s.,:;!?¡¿*«»"'“”‘’\-–—]*`;

const per = String.raw`(?:\s+por\s+${oneOf(periods)})?`;

const countLabel = new RegExp(
  String.raw`^${edge}(?:${oneOf(counters)}\s+de\s+${oneOf(resources)}${per}|${oneOf(tallies)}(?:\s+de\s+${oneOf(activities)})?${per})${edge}$`,
  "u",
);

const countId = new RegExp(
  `^${oneOf([...counters.map((head) => head.replace("°", "")), ...tallies])}(?:-${oneOf(["de", "por", ...activities, ...periods])})*$`,
);

const holdsFigure = (field: ScalarField) =>
  field.type !== "boolean" && field.type !== "date";

const fold = (value: string) => value.normalize("NFKC").toLowerCase();

const plain = (value: string) => fold(unaccented(value));

const either = (pattern: RegExp, entry: Named) =>
  pattern.test(fold(entry.id)) || pattern.test(fold(entry.label));

const both = (pattern: RegExp, entry: Named) =>
  pattern.test(fold(entry.id)) && pattern.test(fold(entry.label));

const namesPrice = (entry: Named) => either(priceWord, entry);

const namesPartida = (partidas: ReadonlySet<string>) => (entry: Named) =>
  partidas.has(fold(entry.id)) ||
  either(partidaWord, entry) ||
  fold(entry.label)
    .split(/[^\p{L}\p{N}-]+/u)
    .some((word) => partidas.has(word));

const chargeWord =
  /(?<![\p{L}\p{N}])(?:pagar|pagos?|impuestos?|iva|i\.\s*v\.\s*a\.?)(?![\p{L}\p{N}])/u;

const namesCharge = (entry: Named) =>
  [entry.id, entry.label].some(
    (value) => namesMoney(value) || chargeWord.test(plain(value)),
  );

const counts = (column: ScalarField) =>
  column.type === "number" &&
  countLabel.test(plain(column.label)) &&
  countId.test(plain(column.id));

const isKey = (column: ScalarField) =>
  column.type === "text" && both(keyName, column);

type Holder = { priced: boolean; keyed: boolean; moneyed: boolean };

function columnFigures(
  table: Table,
  ofPartida: (entry: Named) => boolean,
  holder: Holder,
) {
  const priced = holder.priced || namesPrice(table);
  const keyed = holder.keyed || [table, ...table.columns].some(ofPartida);
  const moneyed = holder.moneyed || namesCharge(table);
  const key = keyed && !priced ? table.columns.find(isKey) : undefined;

  return table.columns.flatMap((column, position) =>
    holdsFigure(column) &&
    (priced ||
      column.type === "money" ||
      namesPrice(column) ||
      (keyed && column !== key && (moneyed || !counts(column))))
      ? [position]
      : [],
  );
}

export function screenFields(
  fields: AnnexField[],
  partidas: ReadonlySet<string>,
  annex: { id: string; title: string },
): Screened {
  const ofPartida = namesPartida(partidas);
  const named = { id: annex.id, label: annex.title };
  const holder = {
    priced: namesPrice(named),
    keyed: ofPartida(named),
    moneyed: namesCharge(named),
  };
  const verdicts = fields.map((field, index): Screened => {
    if (field.type !== "table") {
      const figure =
        holdsFigure(field) &&
        (holder.priced ||
          holder.keyed ||
          field.type === "money" ||
          namesPrice(field) ||
          ofPartida(field));

      return {
        kept: figure ? [] : [field],
        figures: figure ? [{ field: index }] : [],
      };
    }

    const figures = new Set(columnFigures(field, ofPartida, holder));
    const columns = field.columns.filter(
      (_, position) => !figures.has(position),
    );

    return {
      kept: columns.every(isKey) ? [] : [{ ...field, columns }],
      figures: [...figures].map((column) => ({ field: index, column })),
    };
  });

  return {
    kept: verdicts.flatMap((verdict) => verdict.kept),
    figures: verdicts.flatMap((verdict) => verdict.figures),
  };
}

const offering =
  "puede llevar un precio o una cifra de una Partida, y la oferta económica tiene el único precio de cada Partida.";

export function figureIssues({
  annexes = [],
  items = [],
}: TenderDocument): Issue[] {
  const partidas = new Set(items.map((item) => item.id));

  return annexes.flatMap((annex, at) =>
    screenFields(annex.fields, partidas, annex).figures.map(
      ({ field, column }) => {
        const entry = annex.fields[field];
        const path = "annexes." + at + ".fields." + field;

        return entry.type === "table" && column !== undefined
          ? {
              path: path + ".columns." + column,
              message:
                "La columna «" +
                entry.columns[column].label +
                "» de «" +
                entry.label +
                "» en el Anexo «" +
                annex.title +
                "» " +
                offering,
            }
          : {
              path,
              message:
                "El campo «" +
                entry.label +
                "» del Anexo «" +
                annex.title +
                "» " +
                offering,
            };
      },
    ),
  );
}
