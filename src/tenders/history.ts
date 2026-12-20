import { correction } from "./quantities";
import { startWork, work } from "./repurchase";
import { z } from "zod";
import { verifySources } from "../server/files";
import {
  citation,
  type Citation,
  type DocumentText,
} from "../shared/contracts";
import {
  buyerPending,
  datumPath,
  id,
  money,
  tenderParts,
  text,
  tenderWrite,
  type buyerRoles,
  type TenderDocument,
  type TenderStatus,
  type TenderWrite,
} from "./schema";
import { affirms } from "./affirmation";
import { datesIn, numbersIn } from "./stated";
import { escaped, findQuote, quoteSpans } from "../shared/quote";
import { Rejected, type Issue } from "./rules";
import { canWrite, type Writer } from "../shared/writers";

export const historyParts = [
  "requirement",
  "previousTender",
  "general",
  "items",
] as const;

export type HistoryPart = (typeof historyParts)[number];

type Role = (typeof buyerRoles)[number];

export const maxFacts = 500;

const position = /^(?:0|[1-9]\d*)$/;

function datumIn(
  schema: z.core.$ZodType,
  keys: readonly string[],
): z.core.$ZodType | undefined {
  const [key, ...rest] = keys;

  if (schema instanceof z.ZodOptional) return datumIn(schema.unwrap(), keys);

  if (schema instanceof z.ZodUnion)
    return schema.options
      .map((option) =>
        option === buyerPending ? undefined : datumIn(option, keys),
      )
      .find((found) => found !== undefined);

  if (schema instanceof z.ZodObject)
    return key !== undefined && Object.hasOwn(schema.shape, key)
      ? datumIn(schema.shape[key], rest)
      : undefined;

  if (schema instanceof z.ZodArray)
    return key !== undefined && position.test(key) && Number(key) < maxFacts
      ? datumIn(schema.element, rest)
      : undefined;

  return key === undefined ? schema : undefined;
}

const datumAt = (path: string) => {
  const [head, ...keys] = path.split(".");
  const part = z.enum(historyParts).safeParse(head);

  return part.success ? datumIn(tenderParts[part.data], keys) : undefined;
};

const namesDatum = (path: string) => datumAt(path) !== undefined;

export const isAmount = (path: string) => datumAt(path) === money;

export const fact = z.strictObject({
  path: datumPath.refine(
    namesDatum,
    "La ruta no nombra un dato de la Ficha: cada elemento de una lista lleva su posición, de 0 a " +
      (maxFacts - 1) +
      ", y la ruta termina en un dato.",
  ),
  value: z.union([z.string(), z.number(), z.boolean()]),
  citation,
});

export type Fact = z.infer<typeof fact>;

export const dimensions = [
  "scope",
  "quantities",
  "deadlines",
  "budget",
] as const;

export type Dimension = (typeof dimensions)[number];

const change = z.discriminatedUnion("dimension", [
  z.strictObject({ dimension: z.literal("scope"), value: text.optional() }),
  z.strictObject({
    dimension: z.literal("quantities"),
    value: z.record(id, z.number().positive()).optional(),
  }),
  z.strictObject({
    dimension: z.literal("deadlines"),
    value: z.number().int().positive().optional(),
  }),
  z.strictObject({ dimension: z.literal("budget"), value: money.optional() }),
]);

const confirmation = z.strictObject({
  path: datumPath.refine(
    isAmount,
    "La ruta no nombra un monto de la licitación anterior.",
  ),
  value: money,
  quote: text,
});

export const need = z.strictObject({
  guided: z.boolean().optional(),
  work: work.optional(),
  corrections: z.array(correction).optional(),
  exclusions: z.array(text).optional(),
  previousTender: text,
  changes: z
    .array(change)
    .refine(
      (changes) =>
        new Set(changes.map((entry) => entry.dimension)).size ===
        changes.length,
      "Dimensión repetida.",
    ),
  confirmed: z
    .array(confirmation)
    .refine(
      (confirmed) =>
        new Set(confirmed.map((entry) => entry.path)).size === confirmed.length,
      "Monto repetido.",
    )
    .optional(),
});

export type Need = z.infer<typeof need>;

export function retainDecisions(next: Need, stored: Need | null): Need {
  const prior =
    stored?.previousTender === next.previousTender ? stored : undefined;
  const result = keepCorrections(next, prior);
  if (prior?.work) result.work = prior.work;
  else if (next.guided) result.work = startWork();
  if (prior?.exclusions) preserveScope(result, prior);
  return result;
}
function keepCorrections(next: Need, prior?: Need): Need {
  const result = { ...next };
  delete result.corrections;
  if (prior?.corrections) result.corrections = prior.corrections;
  return result;
}
function preserveScope(result: Need, prior: Need) {
  result.exclusions ??= prior.exclusions;
  const scope = prior.changes.find((c) => c.dimension === "scope");
  if (scope && !result.changes.some((c) => c.dimension === "scope"))
    result.changes = [...result.changes, scope];
}

const plain = (text: string) => text.normalize("NFKC").replace(/\s+/gu, " ");

const scale =
  /(?<![\p{L}\p{N}])(?:mil|miles|mill[oó]n|millones|m\.? ?m\.?|uf|utm)(?![\p{L}\p{N}])/iu;

const otherCurrency = /[^\P{Sc}$]|\p{L}\$|\p{Lu} \$/u;

const codeBefore = /(?<![\p{L}\p{N}])(?!CLP )\p{Lu}+ $/u;

const wordsAfter =
  /^(?: ?(?:pesos|clp|iva incluido|impuestos incluidos)(?![\p{L}\p{N}]))*(?: y(?![\p{L}\p{N}])|(?! ?\p{L}))/iu;

const inFullDigits = (message: string) =>
  !scale.test(message) &&
  !otherCurrency.test(message) &&
  numbersIn(message).every(
    ({ index, text }) =>
      !codeBefore.test(message.slice(0, index)) &&
      wordsAfter.test(message.slice(index + text.length)),
  );

function statesOnly(quote: string, value: number) {
  const amounts = numbersIn(quote);

  return (
    amounts.length > 0 && amounts.every((amount) => amount.value === value)
  );
}

export function confirmationIssues(
  stated: Need,
  said: readonly string[],
): Issue[] {
  const messages = said.map(plain);

  return (stated.confirmed ?? []).flatMap(({ path, value, quote }) => {
    const words = plain(quote);
    const holding = messages.filter((message) => findQuote(message, words));

    if (holding.length === 0)
      return [
        {
          path,
          message:
            "Ningún mensaje del comprador en esta conversación dice «" +
            clipped(quote, 300) +
            "».",
        },
      ];

    const written = holding.filter(inFullDigits);

    if (written.length === 0)
      return [
        {
          path,
          message:
            "El comprador debe escribir el monto con todos sus dígitos, sin escala ni otra moneda, por ejemplo «Confirmo $500.000.000».",
        },
      ];

    if (!statesOnly(words, value))
      return [
        {
          path,
          message:
            "La cita del comprador debe indicar solo el monto confirmado, " +
            value +
            " pesos.",
        },
      ];

    return written.some((message) => affirms(message, value))
      ? []
      : [
          {
            path,
            message:
              "El mensaje del comprador no lo afirma: niega, excluye, pregunta o condiciona el monto de " +
              value +
              " pesos. Pídele que escriba «Confirmo» y el monto con todos sus dígitos.",
          },
        ];
  });
}

const container = z.union([
  z.array(z.unknown()),
  z.record(z.string(), z.unknown()),
]);

function amountsAt(value: unknown, path: string): [string, number][] {
  if (isAmount(path)) {
    const amount = money.safeParse(value);

    return amount.success ? [[path, amount.data]] : [];
  }

  const node = container.safeParse(value);

  return node.success
    ? Object.entries(node.data).flatMap(([key, child]) =>
        amountsAt(child, path + "." + key),
      )
    : [];
}

const amountsIn = (data: TenderDocument) =>
  new Map(historyParts.flatMap((part) => amountsAt(data[part], part)));

export function confirmedAmounts(data: TenderDocument, stated: Need | null) {
  const amounts = amountsIn(data);

  return (stated?.confirmed ?? []).flatMap(({ path, value }) =>
    amounts.get(path) === value ? [path] : [],
  );
}

export function unconfirmedAmounts(
  data: TenderDocument,
  stated: Need | null,
): Issue[] {
  if (!stated) return [];

  const confirmed = new Map(
    (stated.confirmed ?? []).map(({ path, value }) => [path, value]),
  );

  return [...amountsIn(data)].flatMap(([path, amount]) =>
    confirmed.get(path) === amount
      ? []
      : [
          {
            path,
            message:
              "Dato pendiente: procurement. " +
              (confirmed.has(path)
                ? "El monto difiere del que confirmó Abastecimiento."
                : "Abastecimiento no confirmó el monto."),
          },
        ],
  );
}

export const extraction = z.strictObject({
  need,
  facts: z.array(fact).max(maxFacts),
});

export type Extraction = z.infer<typeof extraction>;

export type Question = { dimension: Dimension; role: Role; text: string };

export type Pending = {
  path: string;
  role: Role;
  reason: string;
  placed: boolean;
};

export type Conflict = { name: string; codes: string[]; unreadable: boolean };

export type Reconstruction = {
  writes: TenderWrite[];
  withheld: HistoryPart[];
  pending: Pending[];
  unverified: string[];
  questions: Question[];
  conflicts: Conflict[];
};

export const tenderCode = /\b\d+-\d+-[A-Z][A-Z\d]\d{2}\b/;

export const wholeCode = new RegExp("^" + tenderCode.source + "$");

const dash = "[\\p{Pd}\\u2212]";

const codeBody =
  "\\p{Nd}+" +
  dash +
  "\\s*\\p{Nd}+" +
  dash +
  "\\s*(?=[\\p{L}\\p{N}]{0,3}\\p{L})[\\p{L}\\p{N}]{2,4}(?![\\p{L}\\p{N}])";

const codeShaped = new RegExp(
  '(?<!\\p{N}|licitaci[oó]n antecedente \\p{N}+\\s*:\\s*[«"“]?\\s*)' + codeBody,
  "giu",
);

const anyCode = new RegExp("(?<!\\p{N})" + codeBody, "giu");

const earlier =
  "\\s+(?:anterior(?:es)?|previ[oa]s?|precedentes?|antecedentes?)";

const priorContract = new RegExp(
  "(?<![\\p{L}\\p{N}])(?:(?:contratos?|contrataci[oó]n(?:es)?|adjudicaci[oó]n(?:es)?|procesos?|licitaci[oó]n(?:es)?)" +
    earlier +
    "|contratos?\\s+vigentes?|antecedentes?\\s+de\\s+(?:las?\\s+)?contrataci[oó]n(?:es)?(?!" +
    earlier +
    "))(?![\\p{L}\\p{N}])",
  "giu",
);

const normalised = (token: string) =>
  token
    .normalize("NFKC")
    .replace(/\s+/g, "")
    .replace(new RegExp(dash, "gu"), "-")
    .toUpperCase();

const abbreviation =
  "(?<![\\p{L}\\p{N}])(?:n|n[º°]|nros?|n[uú]ms?|refs?|arts?|p[aá]gs?|incs?|c[oó]d|lic|doc|res|exp|ord|dto|sra?|av|aprox|cfr?|vid|ej)";

const declaration = new RegExp(
  '(?<![\\p{L}\\p{N}])(?:(licitaci[oó]n p[uú]blica id|id(?: de la)? licitaci[oó]n|(?:n[º°]|nro\\.?|n[uú]mero) de (?:la )?licitaci[oó]n|c[oó]digo de (?:la )?licitaci[oó]n)|licitaci[oó]n p[uú]blica(?=\\s*:?\\s*[«"“]?\\s*\\p{N}))(?![\\p{L}\\p{N}])(\\s*[:«"“])?([^]*?)(?:(?:(?<!' +
    abbreviation +
    ")\\.|[!?])(?=\\s|$)|$)",
  "giu",
);

const candidate =
  /«([^«»]*)»|"([^"]*)"|“([^“”]*)”|'([^']*)'|‘([^‘’]*)’|[^\s«»"“”'‘’]*\p{N}[^\s«»"“”'‘’]*/gu;

const edges = /^[.,;:!?¡¿()[\]]+|[.,;:!?¡¿()[\]]+$/g;

const candidatesIn = (text: string) =>
  Array.from(text.matchAll(candidate), ([token, ...quoted]) =>
    (
      quoted.find((inner) => inner !== undefined)?.trim() ??
      token.replace(edges, "")
    ).toUpperCase(),
  );

function unreadable([, named, explicit = "", body]: RegExpExecArray) {
  const candidates = candidatesIn(explicit + body);

  return candidates.length === 0
    ? named !== undefined && explicit !== ""
    : candidates.some((entry) => !wholeCode.test(entry));
}

export function identityOf(file: DocumentText) {
  const text = file.pages.join("\n");
  const stated = text.replace(/\p{Cf}/gu, "").matchAll(codeShaped);

  return {
    codes: [
      ...new Set(Array.from(stated, ([token]) => normalised(token))),
    ].sort(),
    unreadable: Array.from(text.matchAll(declaration)).some(unreadable),
  };
}

export const conflicting = (files: DocumentText[], code: string) =>
  files.flatMap((file) => {
    const { codes, unreadable } = identityOf(file);

    return !unreadable && codes.length === 1 && codes[0] === code.toUpperCase()
      ? []
      : [{ id: file.id, name: file.name, codes, unreadable }];
  });

type Datum = { value: Value; citation?: Citation };
type Data = Map<string, Datum>;

const quantityPath = /^items\.\d+\.quantity$/;

const itemIndex = (path: string) => /^items\.(\d+)\./.exec(path)?.[1];

const itemIndices = (data: ReadonlyMap<string, unknown>) => {
  const named = [...data.keys()].flatMap((path) => {
    const index = itemIndex(path);

    return index === undefined ? [] : [Number(index)];
  });

  return Array.from({ length: Math.max(-1, ...named) + 1 }, (_, index) =>
    String(index),
  );
};

const partidaId = (index: string) => "p" + (Number(index) + 1);

export const dimensionRules = {
  scope: {
    role: "requester",
    data: /^requirement\.scope$/,
    paths: () => ["requirement.scope"],
    defined: (data: Data) => data.has("requirement.scope"),
    changed:
      "La necesidad registrada indica que cambia el alcance. ¿Qué incluye y qué excluye ahora el servicio?",
    missing:
      "La licitación anterior no define el alcance. ¿Qué incluye y qué excluye el servicio?",
  },
  quantities: {
    role: "requester",
    data: quantityPath,
    paths: (data: Data) =>
      itemIndices(data).map((index) => "items." + index + ".quantity"),
    defined: (data: Data) => {
      const indices = itemIndices(data);

      return (
        indices.length > 0 &&
        indices.every((index) => data.has("items." + index + ".quantity"))
      );
    },
    changed:
      "La necesidad registrada indica que cambian las cantidades. ¿Cuál es la nueva cantidad de cada Partida?",
    missing:
      "La licitación anterior no define la cantidad de todas sus Partidas. ¿Cuál es la cantidad de cada Partida?",
  },
  deadlines: {
    role: "requester",
    data: /^general\.contract\.durationMonths$/,
    paths: () => ["general.contract.durationMonths"],
    defined: (data: Data) => data.has("general.contract.durationMonths"),
    changed:
      "La necesidad registrada indica que cambia el plazo. ¿Cuántos meses dura el nuevo contrato?",
    missing:
      "La licitación anterior no define el plazo del contrato. ¿Cuántos meses dura el contrato?",
  },
  budget: {
    role: "finance",
    data: /^budget\.available$/,
    paths: () => [],
    defined: (data: Data) => data.has("previousTender.estimatedAmount"),
    changed:
      "La necesidad registrada indica que cambia el presupuesto. ¿Cuál es el presupuesto disponible?",
    missing:
      "La licitación anterior no indica su monto estimado. ¿Cuál es el presupuesto disponible?",
  },
} as const satisfies Record<
  Dimension,
  {
    role: Role;
    data: RegExp;
    paths: (data: Data) => string[];
    defined: (data: Data) => boolean;
    changed: string;
    missing: string;
  }
>;

type Change = z.infer<typeof change>;

const partidas = (data: Data) => itemIndices(data).map(partidaId);

const listed = (ids: string[]) =>
  ids.length === 1
    ? "la Partida " + ids[0]
    : "las Partidas " + ids.slice(0, -1).join(", ") + " y " + ids.at(-1);

function unanswered(entry: Change, data: Data) {
  const rule = dimensionRules[entry.dimension];

  if (entry.dimension !== "quantities")
    return entry.value === undefined ? rule.changed : undefined;

  const ids = partidas(data);
  const open = ids.filter((id) => entry.value?.[id] === undefined);

  if (ids.length === 0 ? entry.value !== undefined : open.length === 0)
    return undefined;

  return open.length < ids.length
    ? "La necesidad registrada indica que cambian las cantidades. ¿Cuál es la nueva cantidad de " +
        listed(open) +
        "?"
    : rule.changed;
}

function lacking(dimension: Dimension, data: Data) {
  const rule = dimensionRules[dimension];

  if (rule.defined(data)) return undefined;

  const open = partidas(data).filter(
    (id) => !data.has("items." + (Number(id.slice(1)) - 1) + ".quantity"),
  );

  if (dimension !== "quantities" || open.length === 0) return rule.missing;

  return (
    "La licitación anterior no define la cantidad de " +
    listed(open) +
    (open.length === 1
      ? ". ¿Cuál es su cantidad?"
      : ". ¿Cuál es la cantidad de cada una?")
  );
}

function questionsFor(stated: Need, data: Data): Question[] {
  return dimensions.flatMap((dimension) => {
    const entry = stated.changes.find((item) => item.dimension === dimension);
    const rule = dimensionRules[dimension];
    const text = entry ? unanswered(entry, data) : lacking(dimension, data);

    return text ? [{ dimension, role: rule.role, text }] : [];
  });
}

type Mark = { pending: { role: Role; reason: string } };
type Value = Fact["value"] | Mark | [];

const isMark = (value: Value): value is Mark =>
  buyerPending.safeParse(value).success;
type Leaf = { value: Value };
type Branch = { list: boolean; children: Map<string, Node> };
type Node = Leaf | Branch;
type Json = Value | Json[] | { [key: string]: Json } | undefined;

const unsupported =
  "La licitación anterior no lo respalda con una cita verificada.";

const isIndex = (key: string) => /^\d+$/.test(key);

const branch = (list: boolean): Branch => ({ list, children: new Map() });

function nodeAt(node: Node | undefined, keys: string[]): Node | undefined {
  if (!node || keys.length === 0) return node;

  return "children" in node
    ? nodeAt(node.children.get(keys[0]), keys.slice(1))
    : undefined;
}

function place(root: Branch, keys: string[], value: Value) {
  const [key, ...rest] = keys;

  if (rest.length === 0) {
    root.children.set(key, { value });

    return;
  }

  const child = root.children.get(key);
  const next = child && "children" in child ? child : branch(isIndex(rest[0]));

  root.children.set(key, next);
  place(next, rest, value);
}

function remove(root: Branch, keys: string[]) {
  const parent = nodeAt(root, keys.slice(0, -1));

  if (parent && "children" in parent) parent.children.delete(keys.at(-1) ?? "");
}

function json(node: Node): Json {
  if ("value" in node) return node.value;

  const entries = [...node.children].map(
    ([key, child]) => [key, json(child)] as const,
  );

  if (!node.list) return Object.fromEntries(entries);

  const length = Math.max(-1, ...entries.map(([key]) => Number(key))) + 1;
  const items = new Map(entries);

  return Array.from({ length }, (_, index) => items.get(String(index)));
}

const startsWith = (keys: string[], prefix: string[]) =>
  prefix.every((key, index) => keys[index] === key);

type Placed = { keys: string[]; mark: Mark };

type Settled = { marks: Placed[]; dropped: string[][] } & (
  { written: true; value: TenderWrite } | { written: false }
);

function settle(
  part: HistoryPart,
  root: Branch,
  markOf: (keys: string[]) => Mark,
): Settled {
  const marks: Placed[] = [];
  const dropped: string[][] = [];

  for (let round = 0; round < 64; round++) {
    const parsed = tenderWrite.safeParse({ part, value: json(root) });

    if (parsed.success)
      return { written: true, value: parsed.data, marks, dropped };

    for (const issue of parsed.error.issues) {
      const keys = issue.path.slice(1).map(String);

      if (
        keys.length === 0 ||
        marks.some((placed) => startsWith(keys, placed.keys))
      )
        return { written: false, marks, dropped };

      if (issue.code === "unrecognized_keys") {
        for (const key of issue.keys) {
          remove(root, [...keys, key]);
          dropped.push([...keys, key]);
        }

        continue;
      }

      if (nodeAt(root, keys)) {
        remove(root, keys);
        dropped.push(keys);
      } else if (issue.code === "invalid_type" && issue.expected === "array")
        place(root, keys, []);
      else {
        const mark = markOf(keys);

        place(root, keys, mark);
        marks.push({ keys, mark });
      }
    }
  }

  return { written: false, marks, dropped };
}

const keysOf = (path: string) => path.split(".").slice(1);

const verifies = (source: Citation, files: DocumentText[]) =>
  verifySources([source], files).length === 1;

type Reading = { value: Fact["value"]; index: number; text: string };

type Reader = (text: string) => Reading[];

type Cited = ReadonlyMap<string, Fact["value"]>;

type Unit = (after: string) => boolean;

type Measure = {
  path: RegExp;
  label: (position: string) => string;
  read: Reader;
  unit: (path: string, cited: Cited) => Unit;
};

const followedBy = (after: string, unit: string) =>
  new RegExp("^\\s*(?:" + unit + ")(?![\\p{L}\\p{N}])", "iu").test(after);

const unitless: Measure["unit"] = () => () => true;

const inUnit =
  (unit: string): Measure["unit"] =>
  () =>
  (after) =>
    followedBy(after, unit);

const counted =
  (noun: string): Measure["unit"] =>
  () =>
  (after) =>
    !/^\s*[\p{L}%$]/u.test(after) || followedBy(after, noun);

const inPartidaUnit: Measure["unit"] = (path, cited) => {
  const unit = text.safeParse(cited.get(path.replace(/quantity$/, "unit")));

  return (after) =>
    unit.success && followedBy(after, escaped(unit.data) + "(?:e?s)?");
};

const measures: Measure[] = [
  {
    path: /^previousTender\.publishedOn$/,
    label: () => "fecha de publicaci[oó]n|publicad[ao]",
    unit: unitless,
    read: datesIn,
  },
  {
    path: /^previousTender\.awardedOn$/,
    label: () => "fecha de adjudicaci[oó]n|adjudicad[ao]",
    unit: unitless,
    read: datesIn,
  },
  {
    path: /^previousTender\.schedule\.questionsEnd$/,
    label: () => "(?:fin del per[ií]odo|fecha final) de preguntas",
    unit: unitless,
    read: datesIn,
  },
  {
    path: /^previousTender\.schedule\.answersPublication$/,
    label: () => "publicaci[oó]n de (?:las )?respuestas",
    unit: unitless,
    read: datesIn,
  },
  {
    path: /^previousTender\.schedule\.closing$/,
    label: () => "cierre de (?:la )?recepci[oó]n de (?:las? )?ofertas?",
    unit: unitless,
    read: datesIn,
  },
  {
    path: /^previousTender\.schedule\.opening$/,
    label: () => "apertura de (?:las )?ofertas",
    unit: unitless,
    read: datesIn,
  },
  {
    path: /^previousTender\.schedule\.award$/,
    label: () => "adjudicaci[oó]n programada",
    unit: unitless,
    read: datesIn,
  },
  {
    path: /^previousTender\.bidders$/,
    label: () => "ofertas recibidas|oferentes",
    unit: counted("oferentes?|ofertas?"),
    read: numbersIn,
  },
  {
    path: /^previousTender\.background\.(\d+)\.bidders$/,
    label: (position) =>
      "oferentes de la licitaci[oó]n antecedente " + position,
    unit: counted("oferentes?|ofertas?"),
    read: numbersIn,
  },
  {
    path: /^previousTender\.criteria\.(\d+)\.weight$/,
    label: (position) => "ponderaci[oó]n del criterio " + position,
    unit: inUnit("%|por ciento"),
    read: numbersIn,
  },
  {
    path: /^general\.openingStages$/,
    label: () => "etapas de apertura(?: de (?:las )?ofertas)?",
    unit: counted("etapas?"),
    read: numbersIn,
  },
  {
    path: /^general\.contract\.durationMonths$/,
    label: () => "(?:plazo|duraci[oó]n) del contrato",
    unit: inUnit("mes(?:es)?"),
    read: numbersIn,
  },
  {
    path: /^items\.(\d+)\.quantity$/,
    label: (position) => "cantidad de la partida p" + position,
    unit: inPartidaUnit,
    read: numbersIn,
  },
];

const gap = /^[\s:=]*(?:(?:de|del|el|es|en|fue|hasta)\s+)?/iu;

const undetermined =
  /(?<![\p{L}\p{N}])(?:no|sin|ni|excepto|desiert[oa]s?|por\s+determinar)(?![\p{L}\p{N}])/iu;

function labelled(quote: string, label: string) {
  const found = new RegExp(
    "(?<![\\p{L}\\p{N}])(?:" + label + ")(?![\\p{L}\\p{N}])",
    "iu",
  ).exec(quote);

  return found ? quote.slice(found.index + found[0].length) : undefined;
}

const sentenceEnd = /[.!?](?=\s|$)/g;

function placesOf(
  { attachmentId, page, quote }: Citation,
  files: DocumentText[],
) {
  const text =
    files.find((file) => file.id === attachmentId)?.pages[page - 1] ?? "";
  const ends = [
    0,
    ...Array.from(text.matchAll(sentenceEnd), (end) => end.index + 1),
    text.length,
  ];

  return quoteSpans(text, quote).map(({ start, end }) => {
    const from = Math.max(...ends.filter((at) => at <= start));
    const to = Math.min(...ends.filter((at) => at >= end));

    return { sentence: text.slice(from, to), tail: text.slice(end, to) };
  });
}

function stated(
  { path, value, citation }: Fact,
  cited: Cited,
  files: DocumentText[],
) {
  const measure = measures.find((entry) => entry.path.test(path));

  if (!measure) return true;

  const places = placesOf(citation, files);

  if (places.some(({ sentence }) => undetermined.test(sentence))) return false;

  const position = String(Number(measure.path.exec(path)?.[1]) + 1);
  const rest = labelled(citation.quote, measure.label(position));

  if (rest === undefined) return false;

  const readings = measure.read(rest);
  const [first] = readings;
  const unit = measure.unit(path, cited);

  return (
    first?.index === gap.exec(rest)?.[0].length &&
    readings.every((reading) => reading.value === value) &&
    places.every(({ tail }) =>
      unit(rest.slice(first.index + first.text.length) + tail),
    )
  );
}

const ownersOf = (page: string, code: string) => {
  const text = page.replace(/\p{Cf}/gu, "").normalize("NFKC");

  return new Set([
    ...Array.from(text.matchAll(anyCode)).flatMap(([token]) =>
      normalised(token) === code.toUpperCase() ? [] : [normalised(token)],
    ),
    ...Array.from(text.matchAll(priorContract), ([marker]) =>
      marker.replace(/\s+/g, " ").slice(0, 40),
    ),
  ]);
};

type Owners = ReadonlyMap<string, Set<string>[]>;

function refusalOf({ path, citation }: Fact, owners: Owners) {
  const named = path.startsWith("previousTender.background.")
    ? []
    : [...(owners.get(citation.attachmentId)?.[citation.page - 1] ?? [])];

  return named.length > 0
    ? "El documento de la cita nombra " +
        named
          .slice(0, 3)
          .map((owner) => "«" + owner + "» en la página " + citation.page)
          .join(", ") +
        ", así que el dato puede ser de otra licitación."
    : undefined;
}

const clipped = (text: string, max: number) => {
  const flat = text.replace(/\s+/g, " ").trim();

  return flat.length > max ? flat.slice(0, max - 1) + "…" : flat;
};

const toConfirm = ({ page, quote }: Citation, name: string) => ({
  pending: {
    role: "procurement" as const,
    reason:
      "Confirma el monto: el PDF «" +
      clipped(name, 120) +
      "» dice «" +
      clipped(quote, 300) +
      "» en la página " +
      page +
      ".",
  },
});

function verified(facts: Fact[], files: DocumentText[], code: string) {
  const data: Data = new Map();
  const unverified: string[] = [];
  const refusals = new Map<string, string>();
  const foreign = new Set(conflicting(files, code).map((file) => file.id));
  const owners: Owners = new Map(
    files.map((file) => [
      file.id,
      file.pages.map((page) => ownersOf(page, code)),
    ]),
  );
  const names = new Map(files.map((file) => [file.id, file.name]));
  const accepted = (entry: Fact) =>
    !foreign.has(entry.citation.attachmentId) &&
    !entry.path.endsWith(".id") &&
    (entry.path !== "previousTender.code" || entry.value === code) &&
    verifies(entry.citation, files);
  const units = new Map<string, Fact["value"]>();

  for (const entry of facts)
    if (
      /^items\.\d+\.unit$/.test(entry.path) &&
      !units.has(entry.path) &&
      accepted(entry) &&
      refusalOf(entry, owners) === undefined
    )
      units.set(entry.path, entry.value);

  for (const entry of facts) {
    const amount = isAmount(entry.path);
    const refused =
      accepted(entry) && !amount ? refusalOf(entry, owners) : undefined;
    const usable =
      !data.has(entry.path) &&
      accepted(entry) &&
      refused === undefined &&
      (amount || stated(entry, units, files));

    if (usable)
      data.set(entry.path, {
        value: amount
          ? toConfirm(
              entry.citation,
              names.get(entry.citation.attachmentId) ?? "",
            )
          : entry.value,
        citation: entry.citation,
      });
    else unverified.push(entry.path);

    if (refused !== undefined && !refusals.has(entry.path))
      refusals.set(entry.path, refused);

    const index = itemIndex(entry.path);

    if (!usable && index !== undefined && accepted(entry))
      data.set("items." + index + ".id", { value: partidaId(index) });
  }

  if (!data.has("previousTender.code"))
    data.set("previousTender.code", { value: code });

  for (const path of data.keys()) refusals.delete(path);

  return { data, unverified, refusals };
}

function answered(
  data: Data,
  stated: Need,
  questions: Question[],
  markOf: (path: string) => Mark,
): Data {
  const next: Data = new Map(data);
  const replace = (path: string, value: Fact["value"] | undefined) => {
    next.delete(path);

    if (value !== undefined) next.set(path, { value });
  };

  for (const entry of stated.changes)
    switch (entry.dimension) {
      case "scope":
        replace("requirement.scope", entry.value);
        break;
      case "deadlines":
        replace("general.contract.durationMonths", entry.value);
        break;
      case "budget":
        break;
      case "quantities":
        for (const index of itemIndices(data))
          replace(
            "items." + index + ".quantity",
            entry.value?.["p" + (Number(index) + 1)],
          );
    }

  for (const { path, value } of stated.confirmed ?? [])
    next.set(path, { value, citation: data.get(path)?.citation });

  for (const { dimension } of questions)
    for (const path of dimensionRules[dimension].paths(data))
      if (!next.has(path)) next.set(path, { value: markOf(path) });

  return next;
}

function rebuild(
  part: HistoryPart,
  data: Data,
  markOf: (path: string) => Mark,
) {
  const own = [...data].filter(([path]) => path.startsWith(part + "."));

  if (own.length === 0)
    return {
      pending: [{ path: part, ...markOf(part).pending, placed: false }],
      dropped: [],
      cited: [],
    };

  const root = branch(part === "items");

  for (const [path, datum] of own) place(root, keysOf(path), datum.value);

  if (part === "items")
    for (const index of itemIndices(data))
      place(root, [index, "id"], partidaId(index));

  const settled = settle(part, root, (keys) =>
    markOf([part, ...keys].join(".")),
  );
  const pending = [
    ...own.flatMap(([path, { value }]) =>
      isMark(value)
        ? [{ path, ...value.pending, placed: settled.written }]
        : [],
    ),
    ...settled.marks.map(({ keys, mark }) => ({
      path: [part, ...keys].join("."),
      ...mark.pending,
      placed: settled.written,
    })),
  ];
  const dropped = settled.dropped.map((keys) => [part, ...keys].join("."));

  if (!settled.written) return { pending, dropped, cited: [] };

  const cited = own.flatMap(([path, datum]) => {
    const node = nodeAt(root, keysOf(path));

    return datum.citation &&
      node &&
      "value" in node &&
      node.value === datum.value
      ? [[path, datum.citation] as const]
      : [];
  });

  return { write: settled.value, pending, dropped, cited };
}

const unstatedBudget =
  "Solo Finanzas fija el presupuesto disponible de la recompra, y la necesidad registrada no lo indica.";

const budgetAnswer = (stated: Need) =>
  stated.changes.flatMap((entry) =>
    entry.dimension === "budget" && entry.value !== undefined
      ? [entry.value]
      : [],
  )[0];

const unchecked = (): Mark => ({
  pending: { role: "procurement", reason: unsupported },
});

function valid(cited: Data) {
  const invalid = historyParts.flatMap(
    (part) => rebuild(part, cited, unchecked).dropped,
  );
  const data: Data = new Map();

  for (const [path, datum] of cited) {
    const index = /^items\.(\d+)\./.exec(path)?.[1];

    if (!invalid.some((dropped) => (path + ".").startsWith(dropped + ".")))
      data.set(path, datum);
    else if (index !== undefined)
      data.set("items." + index + ".id", { value: partidaId(index) });
  }

  return { data, invalid };
}

function addExclusions(data: Data, values: string[]) {
  const existing = [...data].filter(([key]) =>
    key.startsWith("requirement.exclusions."),
  );
  const names = new Set(existing.map(([, datum]) => datum.value));
  let index = existing.length;
  for (const value of values) {
    if (names.has(value)) continue;
    names.add(value);
    data.set("requirement.exclusions." + index++, { value });
  }
}

function correctedNeed(need: Need, data: Data): Need {
  if (!need.corrections) return need;
  const quantities = new Map<string, number>();
  for (const edit of need.corrections) {
    const key = "items." + edit.index;
    const cited = data.get(key + ".description")?.citation;
    if (!cited || !sameSource(cited, edit.source)) continue;
    if (data.get(key + ".unit")?.value !== edit.unit) continue;
    data.set(key + ".quantity", { value: edit.quantity });
    quantities.set(edit.id, edit.quantity);
  }
  return {
    ...need,
    changes: need.changes.map((entry) =>
      entry.dimension === "quantities"
        ? {
            ...entry,
            value: { ...entry.value, ...Object.fromEntries(quantities) },
          }
        : entry,
    ),
  };
}

function sameSource(first: Citation, second: Citation) {
  return (
    first.attachmentId === second.attachmentId &&
    first.page === second.page &&
    first.quote === second.quote
  );
}

export function reconstruct(
  { need, facts }: Extraction,
  files: DocumentText[],
): Reconstruction {
  const cited = verified(facts, files, need.previousTender);
  const { data, invalid } = valid(cited.data);
  const stated = correctedNeed(need, data);
  const questions = questionsFor(stated, data);
  const markOf = (path: string): Mark => {
    const dimension = dimensions.find((key) =>
      dimensionRules[key].data.test(path),
    );
    const question = questions.find((entry) => entry.dimension === dimension);

    return {
      pending: {
        role: dimension ? dimensionRules[dimension].role : "procurement",
        reason: question
          ? "Pregunta abierta: " + question.text
          : (cited.refusals.get(path) ?? unsupported),
      },
    };
  };
  const answers = answered(data, stated, questions, markOf);
  addExclusions(answers, stated.exclusions ?? []);
  const parts = historyParts.map((part) => rebuild(part, answers, markOf));
  const withoutPartidas = questions.flatMap((question) =>
    question.dimension === "quantities" && partidas(data).length === 0
      ? [
          {
            path: "items",
            ...markOf("items.0.quantity").pending,
            placed: false,
          },
        ]
      : [],
  );
  const budget = budgetAnswer(stated);
  const forFinance = {
    role: dimensionRules.budget.role,
    reason: questions.some((question) => question.dimension === "budget")
      ? markOf("budget.available").pending.reason
      : unstatedBudget,
  };

  return {
    writes: [
      ...parts.flatMap((part) => (part.write ? [part.write] : [])),
      {
        part: "sources",
        value: Object.fromEntries(parts.flatMap((part) => part.cited)),
      },
      {
        part: "budget",
        value: { available: budget ?? { pending: forFinance } },
      },
    ],
    withheld: historyParts.filter((_, index) => !parts[index].write),
    pending: [
      ...parts.flatMap((part) => part.pending),
      ...withoutPartidas,
      ...(budget === undefined
        ? [{ path: "budget.available", ...forFinance, placed: true }]
        : []),
    ],
    unverified: [
      ...cited.unverified,
      ...invalid,
      ...parts.flatMap((part) => part.dropped),
    ],
    questions,
    conflicts: conflicting(files, stated.previousTender).map(
      ({ name, codes, unreadable }) => ({ name, codes, unreadable }),
    ),
  };
}

const reconstructionParts = [...historyParts, "sources", "budget"] as const;

const withdrawn: Mark = {
  pending: {
    role: "procurement",
    reason:
      "Confirma el monto en su página: Abastecimiento retiró su confirmación.",
  },
};

function assigned(
  node: unknown,
  [key, ...rest]: string[],
  value: unknown,
): unknown {
  if (key === undefined) return value;

  const list = z.array(z.unknown()).safeParse(node);

  if (list.success)
    return list.data.map((child, index) =>
      String(index) === key ? assigned(child, rest, value) : child,
    );

  const fields = z.record(z.string(), z.unknown()).safeParse(node);

  return fields.success && Object.hasOwn(fields.data, key)
    ? { ...fields.data, [key]: assigned(fields.data[key], rest, value) }
    : node;
}

function withAmount(
  data: TenderDocument,
  [path, value]: readonly [string, number | Mark],
): TenderDocument {
  const [head, ...keys] = path.split(".");
  const part = z.enum(historyParts).parse(head);

  if (data[part] === undefined) return data;

  const write = tenderWrite.safeParse({
    part,
    value: assigned(data[part], keys, value),
  });

  return write.success
    ? { ...data, [write.data.part]: write.data.value }
    : data;
}

function withConfirmed(
  data: TenderDocument,
  before: Need | null,
  after: Need,
): TenderDocument {
  const confirmed = after.confirmed ?? [];
  const kept = new Set(confirmed.map((entry) => entry.path));

  return [
    ...confirmed.map(({ path, value }) => [path, value] as const),
    ...(before?.confirmed ?? []).flatMap(({ path }) =>
      kept.has(path) ? [] : [[path, withdrawn] as const],
    ),
  ].reduce(withAmount, data);
}

function processParts(data: TenderDocument) {
  return data.costing?.study
    ? ([...reconstructionParts, "costing"] as const)
    : reconstructionParts;
}

const monthsPath = "general.contract.durationMonths";

// The contract length the person states replaces the rebuilt one at once
// (ADR 0075). Its PDF page no longer backs the value, so it goes too.
function withStatedMonths(data: TenderDocument, stated: Need): TenderDocument {
  const months = stated.changes.find(
    (entry) => entry.dimension === "deadlines",
  )?.value;
  const general = data.general;

  if (typeof months !== "number" || !general) return data;
  if (general.contract.durationMonths === months) return data;

  const sources = Object.fromEntries(
    Object.entries(data.sources ?? {}).filter(([path]) => path !== monthsPath),
  );
  const write = tenderWrite.parse({
    part: "general",
    value: {
      ...general,
      contract: { ...general.contract, durationMonths: months },
    },
  });

  return {
    ...data,
    [write.part]: write.value,
    ...(data.sources && { sources }),
  };
}

// A stated scope or quantity reaches the draft only when history-analyst
// rebuilds it; a contract length, when the draft holds a general part.
export function awaitingRebuild(
  data: TenderDocument,
  stated: Need,
): Dimension[] {
  const holds = (entry: Change) => {
    switch (entry.dimension) {
      case "scope":
        return data.requirement?.scope === entry.value;
      case "deadlines":
        return data.general?.contract.durationMonths === entry.value;
      case "quantities":
        return Object.entries(entry.value ?? {}).every(
          ([id, quantity]) =>
            data.items?.[Number(id.slice(1)) - 1]?.quantity === quantity,
        );
      case "budget":
        return true;
    }
  };

  return stated.changes
    .filter((entry) => entry.value !== undefined && !holds(entry))
    .map((entry) => entry.dimension);
}

// What KAI must tell the person about the changes the draft does not hold
// (ADR 0077). A contract length without a general part cannot be placed: the
// required general data stay pending instead of being invented.
export function notSaved(
  data: TenderDocument,
  awaiting: Dimension[],
): string | undefined {
  if (awaiting.length === 0) return undefined;

  const missingGeneral =
    awaiting.includes("deadlines") && data.general === undefined
      ? " The draft has no general part: the previous tender's PDF lacks its required data, so the contract length stays pending until history-analyst rebuilds it or the person gives that data."
      : "";

  return (
    "NOT saved in the draft: " +
    awaiting.join(", ") +
    ". Tell the person each one is registered but still pending, and never say it was saved, edited or applied." +
    missingGeneral
  );
}

export function withNeed(
  current: { status: TenderStatus; need: Need | null; data: TenderDocument },
  next: Need,
): TenderDocument {
  if (current.status === "published")
    throw new Rejected(409, "La licitación publicada no se puede editar.");

  if (current.need?.previousTender === next.previousTender)
    return withStatedMonths(
      withConfirmed(current.data, current.need, next),
      next,
    );

  const data = { ...current.data };

  for (const part of processParts(data)) delete data[part];

  return data;
}

export function withoutParts(
  current: { status: TenderStatus; data: TenderDocument },
  writer: Writer,
  parts: readonly HistoryPart[],
): TenderDocument {
  const data = { ...current.data };

  for (const part of parts) {
    if (!canWrite(writer, `tender.${part}`))
      throw new Rejected(403, writer + " no puede escribir " + part + ".", [
        { path: part, message: "Parte de otro escritor." },
      ]);

    if (current.status === "published")
      throw new Rejected(409, "La licitación publicada no se puede editar.");

    delete data[part];
  }

  return data;
}
