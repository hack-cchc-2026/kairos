import type { DemoTurn } from "..";
import { noPaidCalls, type Caller, type ToolContext } from "../schemas";
import { affirms } from "../../tenders/affirmation";
import { readStatements } from "../../tenders/demo-statements";
import {
  confirmedAmounts,
  conflicting,
  isAmount,
  tenderCode,
  unconfirmedAmounts,
  type Need,
} from "../../tenders/history";
import { findPending } from "../../tenders/rules";
import { money, type TenderDocument } from "../../tenders/schema";
import { numbersIn } from "../../tenders/stated";
import { reconstructTender } from "./history-analyst";
import { readTender, registerNeed } from "./tender";

const reply = (...lines: string[]) => ({ text: lines.join("\n"), refs: [] });

const listed = (texts: string[]) =>
  texts.length > 1
    ? texts.slice(0, -1).join(", ") + " y " + texts.at(-1)
    : texts.join("");

const confirming = /(?<!\p{L})confirm/iu;

function confirmationsIn(text: string, data: TenderDocument) {
  if (!confirming.test(text)) return [];

  const pending = new Set(findPending(data).map((issue) => issue.path));
  const readings = numbersIn(text);

  return Object.entries(data.sources ?? {})
    .flatMap(([path, source]) => {
      const [stated, ...more] = numbersIn(source.quote);
      const amount = money.safeParse(stated?.value);
      const at = readings.findIndex(
        (reading) => amount.success && reading.value === amount.data,
      );

      if (!isAmount(path) || !pending.has(path) || more.length > 0 || at < 0)
        return [];
      if (!affirms(text, readings[at].value)) return [];

      const before = readings[at - 1];
      const reading = readings[at];

      return [
        {
          at,
          written: reading.text,
          confirmation: {
            path,
            value: reading.value,
            quote: text
              .slice(
                before ? before.index + before.text.length : 0,
                reading.index + reading.text.length,
              )
              .replace(/^[\s,;:.]*(?:y\s+)?/u, ""),
          },
        },
      ];
    })
    .sort((left, right) => left.at - right.at);
}

const askToConfirm =
  "Para confirmarlos, escribí «Confirmo» y cada monto en pesos con todos sus dígitos, por ejemplo «Confirmo $500.000.000».";

function awaitsAmounts({ data }: { data: TenderDocument }) {
  const cited = new Set(Object.keys(data.sources ?? {}));

  return findPending(data).some(
    (issue) => isAmount(issue.path) && cited.has(issue.path),
  );
}

function standing({ need, data }: Standing) {
  const pending = findPending(data);
  const open = new Set(pending.map((issue) => issue.path));
  const confirmed = new Set(confirmedAmounts(data, need));
  const certified = Object.keys(data.sources ?? {}).filter(
    (path) => !open.has(path) && !confirmed.has(path),
  ).length;
  const blocked =
    pending.some((issue) => isAmount(issue.path)) ||
    unconfirmedAmounts(data, need).length > 0;

  return [
    "Ficha: " +
      certified +
      " datos con su página de origen y " +
      confirmed.size +
      (confirmed.size === 1 ? " monto confirmado" : " montos confirmados") +
      " por Abastecimiento.",
    "Pendientes con su rol: " + pending.length + ".",
    ...(blocked
      ? []
      : ["Ningún monto de la licitación anterior bloquea la publicación."]),
    "Revisá la pestaña Ficha.",
  ];
}

type Standing = { need: Need | null; data: TenderDocument };

function unaffirmed(text: string, tender: Standing | null | undefined) {
  if (!tender || !confirming.test(text) || !awaitsAmounts(tender)) return;

  return reply(
    "No registré ningún monto: tu mensaje no afirma los montos pendientes.",
    askToConfirm,
    ...standing(tender),
  );
}

type SetAside = { name: string; codes: string[]; unreadable: boolean };

const reasons: [string, (file: SetAside) => boolean][] = [
  [
    "no se puede leer el código de licitación que declaran",
    (file) => file.unreadable,
  ],
  [
    "son de otra licitación",
    (file) => !file.unreadable && file.codes.length === 1,
  ],
  [
    "indican más de una licitación",
    (file) => !file.unreadable && file.codes.length > 1,
  ],
  [
    "no indican el código de su licitación",
    (file) => !file.unreadable && file.codes.length === 0,
  ],
];

const nameOf = (file: SetAside) =>
  file.unreadable || file.codes.length === 0
    ? file.name
    : file.name + " (" + file.codes.join(", ") + ")";

const setAside = (files: SetAside[]) =>
  reasons.flatMap(([reason, applies]) => {
    const named = files.filter(applies).map(nameOf);

    return named.length > 0
      ? ["No usé estos PDF porque " + reason + ": " + named.join(", ") + "."]
      : [];
  });

export const kaiDemo: DemoTurn = async (input, signal, emit) => {
  const code = tenderCode.exec(input.text)?.[0];

  if (!code && readStatements(input.files).length === 0) return undefined;

  const as = (subagent: Caller["subagent"]): ToolContext => ({
    signal,
    caller: { agent: "kai", subagent },
    conversation: { id: input.conversationId, ownerId: input.ownerId },
    files: input.files,
    paid: noPaidCalls,
  });
  const tender = (await readTender.run({}, as(null))).tender;
  const stored = tender?.need;
  const need = code
    ? stored?.previousTender === code
      ? stored
      : { previousTender: code, changes: [] }
    : stored;

  if (!need)
    return reply(
      "Para reconstruir la Ficha necesito el código de la licitación anterior.",
    );

  const confirmed = code ? [] : confirmationsIn(input.text, tender?.data ?? {});

  if (confirmed.length > 0) {
    const replaced = new Set(confirmed.map((entry) => entry.confirmation.path));

    emit({ type: "activity", label: "registerNeed" });

    const registered = await registerNeed.run(
      {
        ...need,
        confirmed: [
          ...(need.confirmed ?? []).flatMap((entry) =>
            replaced.has(entry.path) ? [] : [entry],
          ),
          ...confirmed.map((entry) => entry.confirmation),
        ],
      },
      as(null),
    );

    if ("rejected" in registered) return reply(registered.rejected);

    const current = (await readTender.run({}, as(null))).tender;

    return reply(
      "Registré los montos que confirmaste: " +
        listed(confirmed.map((entry) => entry.written)) +
        ".",
      ...(current ? standing(current) : []),
    );
  }

  const refused = code ? undefined : unaffirmed(input.text, tender);

  if (refused) return refused;

  if (code) {
    emit({ type: "activity", label: "registerNeed" });
    await registerNeed.run(need, as(null));
  }

  const conflicts = conflicting(input.files, need.previousTender);
  const foreign = new Set(conflicts.map((file) => file.id));
  const facts = readStatements(
    input.files.filter((file) => !foreign.has(file.id)),
  );
  const registered = [
    ...(code ? ["Registré la recompra de la licitación " + code + "."] : []),
    ...setAside(conflicts),
  ];

  if (facts.length === 0)
    return reply(
      ...registered,
      "Adjuntá los PDF de la licitación anterior para reconstruir la Ficha.",
    );

  emit({ type: "activity", label: "history-analyst · reconstructTender" });

  const result = await reconstructTender.run({ facts }, as("history-analyst"));

  if ("rejected" in result) return reply(...registered, result.rejected);

  const written = new Set(
    Object.keys(
      (await readTender.run({}, as(null))).tender?.data.sources ?? {},
    ),
  );
  const pending = new Set(result.pending.map((entry) => entry.path));
  const toConfirm = result.pending.flatMap((entry) =>
    isAmount(entry.path) && written.has(entry.path) ? [entry.reason] : [],
  );
  const pdfs = new Set(facts.map((fact) => fact.citation.attachmentId));

  return reply(
    ...registered,
    "Reconstruí la Ficha desde " +
      pdfs.size +
      " PDF: " +
      [...written].filter((path) => !pending.has(path)).length +
      " datos con su página de origen.",
    "Pendientes con su rol: " + result.pending.length + ".",
    ...(toConfirm.length > 0
      ? [
          "Montos que Abastecimiento debe confirmar en su página:",
          ...toConfirm,
          askToConfirm,
        ]
      : []),
    ...result.questions.map((question) => "Pregunta: " + question.text),
    "Revisá la pestaña Ficha.",
  );
};
