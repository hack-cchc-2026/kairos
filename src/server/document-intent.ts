import type { AgentId } from "../shared/agents";
import type { Input } from "./agent";

const preserveDraft =
  /\b(?:solo lectura|(?<!del |de mi |de este )(?:borrador|documento(?: editable)?) sin cambios|(?:without|do not|don't) (?:edit|chang|modif|updat)\w*)\b/;
const replyVerb = /^(?:respond(?:er?|as)|contest(?:ar?|es))(?:me|nos)?\b/;
const chat = /(?:al|(?:en|por|para)(?: el| este)?)(?: mismo)? chat/;
const message =
  /(?:en|a|para) (?:(?:la|tu|esta|una)(?: (?:misma|proxima|siguiente))? (?:respuesta|conversacion)|(?:el|tu|este|un)(?: (?:mismo|proximo|siguiente))? mensaje)/;
const speech =
  /por (?:voz|audio)|en voz alta|(?:oral|verbal)mente|de (?:forma|manera) (?:oral|verbal)|(?:en|por) (?:una? )?(?:nota|mensaje) de voz/;
const replyTarget = new RegExp(
  String.raw`\b(?:${chat.source}|${message.source}|${speech.source})\b`,
);
const replyReference = new RegExp(
  String.raw`\b(?:que (?:(?:se|te|me|nos) )?\w+|(?:indicad|mencionad|escrit|compartid|dich)[oa]s?|por tu (?:mensaje|respuesta))(?: ${replyTarget.source})+`,
  "g",
);
const restriction =
  /\b(?:sin|no(?: quiero que)?) (?:lo |la )?(?:edit|modifi|cambi[ae]|to[qc]|alter|actuali|guard|hacer cambios|hagas cambios)\w*\b/;
const wholeDraft =
  /^(?:$|[,.!?:;]| (?:ni|y|nada(?! mas)|(?:en )?(?:todo )?(?:el |mi |este )?(?:borrador|documento))\b)/;

const reading =
  /\b(?:paginas?|fuentes?|cita[rs]?|resum\w*|sintesis|lee\w*|revisa|busca|dime|explicame|cuentame|sin cambios|attachments?|summar\w*)\b/;
const question =
  /[¿?]|^(?:(?:en|de|por) )?(?:que|donde|cuando|cuanto\w*|cual(?:es)?|quien|como)\b/;
const inquiry =
  /\bsi \w|^(?:saber|conocer|consultar|averiguar)\b|^\w+ (?:(?:en|por|de) )?(?:que|como|cuanto\w*|cual(?:es)?) /;
const factFollowUp =
  /^(?:y )?(?:el|la|los|las) (?:\w+ )+(?:incluye|contempla|exige|cubre|cambia|aplica|vence|requiere)n?\b/;
const invertedPredicate =
  /^(?:y )?(?:incluye|contempla|exige|cubre|requiere)n? /;
const secondArticle = /^(?:\w+ )+(?:el|la|los|las|un|una|algun|alguna) \w+/;
const bareObject = /^(?:el|la|los|las) \w+ \w+/;
const documentSource =
  /\b(?:pdfs?|adjunt[oa]s?|archivos?|documentos?|borrador(?:es)?|bases)\b(?: (?:editable|adjunt[oa]s?|pdf)\b)*/;
const documentTarget =
  /\b(?:al|en|como|al final del) (?:un |el |mi |este )?(?:nuevo )?(?:borrador|documento)\b(?! (?:editable )?adjunto\b)/;

const revision =
  /^(?:actualiz|edit|modifi|cambia|corr[ie]g|reemplaz|sustitu|reescrib|ajust|acort|elimin|quit|borr[ae]|update|replace)\w*\b|^(?:haz|hacer|dejar?|dar)(?:lo|la|le)? mas /;
const formatting =
  /^subrayar? |^(?:pon|poner|pongas|dejar?|dejes) .*\ben (?:negrita|cursiva|subrayado)\b/;
const addition = new RegExp(
  String.raw`^(?:agreg|anad|incorpor|inclu|pon|insert|add)\w*\b|${formatting.source}`,
);
const summarize = /^resum(?:e|i|ir|as?)(?:lo|la|me)?\b/;
const answerContent =
  /\b(?:citas?|fuentes?|paginas?|referencias?|resum\w*|sintesis|summar\w*)\b/;
const composition =
  /^(?:crea|genera|prepara|haz|hac|escrib|redact|conv[ei]|transform|make)\w* /;
const requestedComposition = /^(?:hagas|crees|generes|prepares) /;
const destination =
  /(?:^\w+ |\b(?:al|en|como|al final del) )(?:un |una |el |la |mi |a )?(?:\w+ )?(?:borrador|documento|parrafo|titulo|subtitulo|seccion|minuta|informe|draft|document)\b/;

const explicitRequest =
  /^¿?(?:(?:me )?(?:puedes|podrias)|(?:quiero|necesito|quisiera|me gustaria)(?: que)?) /;
const draftPrefix = /^en (?:el|mi) (?:borrador|documento editable),? /;
const draftPart = /\b(?:del|de mi) (?:borrador|documento(?: editable)?)\b/;
const editablePart =
  /\b(?:lineas?|parrafos?|oracion(?:es)?|seccion(?:es)?|titulos?|subtitulos?)\b/;
const partTarget = new RegExp(
  String.raw`\b(?:como|en|al) (?:el |la )?(?:\w+ )?${editablePart.source} ${draftPart.source}`,
);
const directedChange =
  /^\w+ en (?:el|mi) borrador\b|\b(?:a|por|con) (?:\d+|(?:el|la|los|las) del? |«|")/;
const detailFromSource =
  /^\w+ (?:el |la |los |las |un |una )?\w+ (?:de \w+ )?(?:del |de (?:este |esta |las |los )?|que \w+ (?:el |la |las |los )?)$/;

function mentionsSource(request: string) {
  const scope = request.replace(
    /\bel resto (?:del|de mi|de este) (?:borrador|documento)\b/g,
    "",
  );
  return documentSource.test(scope);
}

function namesPartAfterDraft(action: string, part: string) {
  const [verb] = action.split(draftPart, 1);
  return (
    /^\w+ $/.test(verb) && editablePart.test(part) && !documentSource.test(part)
  );
}

function hasRevisionTarget(action: string) {
  const target =
    draftPart.exec(action) ??
    documentTarget.exec(action) ??
    destination.exec(action);
  if (!target) return false;

  const rest = action.slice(target.index + target[0].length);
  return (
    /^(?:[.!]?$| (?:a|por|segun|con|para|sin) )/.test(rest) ||
    namesPartAfterDraft(action, rest)
  );
}

function asksForRevision(action: string, needsTarget: boolean) {
  return (
    !needsTarget || directedChange.test(action) || hasRevisionTarget(action)
  );
}

const sourcePhrase = new RegExp(
  String.raw`${documentSource.source}(?: (?:del?|sobre|para) (?!.*\bque\b)[^,.!?]+)?$`,
);

function transfersDetail(action: string) {
  if (partTarget.test(action)) return true;
  const [content] = action.split(documentTarget, 1);
  const source = documentSource.exec(content);
  if (!source) return content !== action;

  const detail = content.slice(0, source.index);
  const rest = content.slice(source.index + source[0].length);
  if (content !== action) return sourcePhrase.test(content.trimEnd());

  return detailFromSource.test(detail) && /^(?:[.!]?$| sin )/.test(rest);
}

const requestedDocument =
  /^(?:(?:un|una|el|la|mi) )?(?:nuev[oa] )?(?:borrador|documento|minuta|informe|draft|document)\b/;
const namedPosition =
  /\b(?:como|en|al) (?:el |la )?(?:primer[oa]?|segund[oa]|tercer[oa]?|ultim[oa]) (?:parrafo|seccion)\b/;

const summaryObject =
  /(?:^resum(?:elo|ela|irlo|irla)|\b(?:resumen|sintesis|citas?|fuentes?|referencias?))$/;

function summarySubject(action: string, target: RegExpExecArray) {
  const before = action.slice(0, target.index).trimEnd();
  if (summaryObject.test(before)) return true;
  if (before.replace(summarize, "").trim())
    return sourcePhrase.test(before) && sourceOf(before) === "attachment";

  const after = action.slice(target.index + target[0].length);
  return target[0].startsWith("en un ") || sourceOf(after) === "attachment";
}

function summaryDestination(action: string) {
  const target = documentTarget.exec(action) ?? namedPosition.exec(action);
  if (!target) return false;
  if (/^(?:al|como|en (?:un|el) nuevo)\b/.test(target[0])) return true;

  return summarySubject(action, target);
}

function asksForAddition(action: string, needsTarget: boolean) {
  if (answerContent.test(action)) return summaryDestination(action);
  if (formatting.test(action))
    return (
      documentTarget.test(action) ||
      !documentSource.test(action.replace(draftPart, ""))
    );

  return !needsTarget || transfersDetail(action);
}

const bidReview = /^(?:evalu|analiz|revis)\w* /;
const bidPreparation =
  /^(?:prepar|envi|redact|gener|crea|escrib|haz|hac|arm|elabor)\w* /;
const bidAction = new RegExp(`${bidReview.source}|${bidPreparation.source}`);
const determiner = /(?:(?:el|la|los|las|este|esta|mi) )?/;
const nounModifier = new RegExp(
  String.raw` del? ${determiner.source}(?:${documentSource.source}|\w+)\b`,
  "g",
);
const material = `${determiner.source}(?:contenido|texto|informacion|datos) del? `;
const sourceNoun = `(?:${material})?${determiner.source}${documentSource.source}(?:${nounModifier.source})?`;
const sourcePrefix = `(?:segun|con|a partir del?|de acuerdo con) ${sourceNoun}`;
const leadingSource = new RegExp(`^${sourcePrefix},? `);
const compositionSource = new RegExp(
  `(${composition.source}|${requestedComposition.source})${sourcePrefix},? `,
);
const useSource = new RegExp(
  `^(?:usa|usar|uses|utiliza|utilizar|utilices) ${sourceNoun},? para `,
);
const prefix = new RegExp(`^(?:${sourcePrefix}|${replyTarget.source})$`);
const infinitive = /^\w+(?:ar|er|ir) /;
const actionStarts = [
  leadingSource,
  useSource,
  explicitRequest,
  revision,
  addition,
  summarize,
  composition,
  bidAction,
  replyVerb,
  /^(?:deja|manten|conserva|respeta|no|sin|lee|dime|explicame|cuentame)\b/,
];

type Clause = { phrase: string; sequential: boolean };

const sequence = /\b(?:luego|ahora|despues|tambien|ademas),? /;
const leadingSequence = new RegExp("^" + sequence.source);
const separators = new RegExp(
  String.raw`(?:, *|\b(?:y|e) )?(${sequence.source})|, *|\b(?:y|e) |(?<=${replyTarget.source}) `,
  "g",
);

function clauses(step: string) {
  const result: Clause[] = [];
  let start = 0;
  let sequential = false;

  for (const separator of step.matchAll(separators)) {
    const next = separator.index + separator[0].length;
    const rest = step.slice(next);
    if (!actionStarts.some((verb) => verb.test(rest))) continue;

    const phrase = step.slice(start, separator.index).trim();
    if (prefix.test(phrase.replace(explicitRequest, ""))) continue;

    result.push({ phrase, sequential });
    sequential =
      Boolean(separator[1]) &&
      !/^(?:y|e) (?:tambien|ademas)/.test(separator[0]);
    start = next;
  }

  result.push({ phrase: step.slice(start), sequential });
  return result;
}

type Form = "question" | "direct" | "imperative" | "inquiry";
type Action = { action: string; kind: Form; source: boolean; reply: boolean };

const imperativeBySubjunctive = new Map([
  ["cambies", "cambia"],
  ["corrijas", "corrige"],
  ["subrayes", "subraya"],
]);

function requestBody(phrase: string) {
  const request = phrase.replace(/^¿/, "").replace(leadingSource, "");
  const direct = explicitRequest.test(request);
  const action = request
    .replace(explicitRequest, "")
    .replace(/^(?:solo|me) /, "")
    .replace(leadingSource, "")
    .replace(useSource, "")
    .replace(compositionSource, "$1");

  if (!direct) return { action, direct };

  const command = action.replace(
    /^\w+/,
    (verb) => imperativeBySubjunctive.get(verb) ?? verb,
  );
  return { action: command, direct };
}

function requestForm(step: string): Form {
  const { action, direct } = requestBody(step);
  if (direct) return "direct";
  if (question.test(step) || question.test(action)) return "question";

  return "imperative";
}

function stepActions(step: string) {
  const commands: Action[] = [];
  const body = step.replace(leadingSequence, "").replace(draftPrefix, "");
  const form = requestForm(body);
  let inInquiry = false;

  for (const { phrase, sequential } of clauses(body)) {
    const { action, direct } = requestBody(phrase);
    const separate = independentEdit(action, sequential, body);
    if (inInquiry && !separate) continue;

    const kind = actionForm(action, separate ? "imperative" : form, direct);
    inInquiry = kind === "inquiry";
    commands.push({
      action,
      kind,
      source: mentionsSource(phrase),
      reply: addressesReply(action),
    });
  }

  return commands;
}

function independentEdit(action: string, sequential: boolean, step: string) {
  return (
    sequential &&
    !/[¿?]/.test(step) &&
    !infinitive.test(action) &&
    specifiesDocument(action)
  );
}

function actionForm(action: string, form: Form, direct: boolean): Form {
  if (asksAboutFacts(action)) return "inquiry";
  if (form === "question") return form;
  if (direct) return "direct";
  if (infinitive.test(action)) return form;

  return "imperative";
}

function steps(request: string) {
  return request.split(
    /; *|(?<=[.!?]) |(?=¿)|(?:\by |, )(?:(?:luego|ahora|despues|ademas),? )?(?=quiero |necesito |quisiera |me gustaria )/,
  );
}

function asksForDeliverable(request: string) {
  const action = request.replace(requestedComposition, "");
  if (requestedDocument.test(action))
    return /^(?:un |una |(?:el |la |mi )?nuev[oa] |documento editable\b)/.test(
      action,
    );

  return (
    /^(?:un |una |el |la )?(?:resumen|sintesis)\b/.test(action) &&
    summaryDestination(action)
  );
}

function asksForComposition(action: string, direct: boolean) {
  if (!composition.test(action)) return direct && asksForDeliverable(action);
  if (answerContent.test(action))
    return (
      requestedDocument.test(action.replace(composition, "")) ||
      summaryDestination(action)
    );
  return destination.test(action);
}

function documentRequest(text: string) {
  const request = normalize(text);
  return { request, actions: steps(request).flatMap(stepActions) };
}

type DocumentRequest = ReturnType<typeof documentRequest>;

function specifiesDocument(action: string) {
  if (documentTarget.test(action) || namedPosition.test(action)) return true;
  if (revision.test(action)) return asksForRevision(action, true);
  if (formatting.test(action)) return draftPart.test(action);

  return requestedDocument.test(
    action.replace(composition, "").replace(requestedComposition, ""),
  );
}

type ReplyScope = "none" | "answer" | "explicit";

function asksForWrite({ request, actions }: DocumentRequest) {
  if (/^documento editable[.!]?$/.test(request)) return true;

  let scope: ReplyScope = actions.some(({ reply }) => reply)
    ? "explicit"
    : "none";
  for (const item of actions) {
    if (writesDocument(item, scope)) return true;
    scope = replyAfter(item, scope);
  }

  return false;
}

function replyAfter({ action, kind }: Action, scope: ReplyScope): ReplyScope {
  if (scope !== "none") return scope;
  if (kind === "question" || kind === "inquiry" || reading.test(action))
    return "answer";

  return scope;
}

const outputActions = [
  documentTarget,
  composition,
  requestedComposition,
  revision,
];

function addressesReply(action: string) {
  if (replyVerb.test(action)) return true;

  const namesOutput = outputActions.some((pattern) => pattern.test(action));
  return replyTarget.test(
    namesOutput ? action.replace(replyReference, "") : action,
  );
}

function targetsReply({ action, reply }: Action, scope: ReplyScope) {
  if (reply) return true;
  if (specifiesDocument(action)) return false;

  return scope === "explicit" || (scope === "answer" && addition.test(action));
}

function writesDocument(item: Action, scope: ReplyScope) {
  const { action, kind, source } = item;
  if (kind === "question" || kind === "inquiry") return false;
  if (targetsReply(item, scope)) return false;

  return requestedEdit(action, kind === "direct", source);
}

function requestedEdit(action: string, direct: boolean, source: boolean) {
  const needsTarget = !direct && source;
  if (revision.test(action)) return asksForRevision(action, needsTarget);
  if (addition.test(action)) return asksForAddition(action, needsTarget);
  if (summarize.test(action)) return summaryDestination(action);

  return asksForComposition(action, direct);
}

// A quoted passage identifies what to read. The next clause can still ask for an edit.
const quotedReading = new RegExp(
  `^(?:lee|revisa|resume) ${sourceNoun} que (?:dice|contiene|indica|incluye) «»$`,
);

function asksAboutFacts(request: string) {
  if (quotedReading.test(request)) return false;
  if (inquiry.test(request) || factFollowUp.test(request)) return true;
  if (
    request.includes(" que ") &&
    !requestedEdit(request, false, mentionsSource(request))
  )
    return true;

  return invertedQuestion(request);
}

function hasFactObject(request: string, nouns: string) {
  if (secondArticle.test(nouns)) return true;
  const [detail] = request.split(documentTarget, 1);
  if (detail !== request && sourcePhrase.test(detail.trimEnd())) return false;

  return bareObject.test(nouns);
}

function invertedQuestion(request: string) {
  const predicate = invertedPredicate.exec(request);
  if (!predicate || documentTarget.exec(request)?.[0].startsWith("al "))
    return false;

  const [nouns] = request
    .slice(predicate[0].length)
    .replace(nounModifier, "")
    .split(/[,.!?]|\b(?:y|e|en|al?|del?|que|como|con|por|segun|para|sin) /, 1);
  return (
    hasFactObject(request, nouns.trim()) &&
    !destination.test(predicate[0] + nouns)
  );
}

function asksToRead({ request, actions }: DocumentRequest) {
  return (
    documentSource.test(request) ||
    reading.test(request) ||
    request.includes("«»") ||
    actions.some(({ kind, reply }) => reply || kind === "inquiry")
  );
}

function asksForInformation(input: DocumentRequest) {
  return (
    asksToRead(input) ||
    explicitRequest.test(input.request) ||
    question.test(input.request)
  );
}

const closingQuote = new Map([
  ["«", "»"],
  ["“", "”"],
  ["‘", "’"],
  ['"', '"'],
  ["'", "'"],
]);

function measurementMark(token: string, previous: string | undefined) {
  if (token === '"') return /\d/.test(previous ?? "");
  return token === "'" && /[\p{L}\d]/u.test(previous ?? "");
}

function maskLiterals(text: string) {
  const endings: string[] = [];
  const tokens = /\\.|[^«»“”‘’"'\\]+|./gsu;
  return text.replace(tokens, (token: string, offset: number) => {
    if (token === endings.at(-1)) {
      endings.pop();
      return "";
    }

    // A measurement such as 2" leaves the rest of the request in scope.
    const end = measurementMark(token, text[offset - 1])
      ? undefined
      : closingQuote.get(token);
    if (end) {
      endings.push(end);
      return endings.length === 1 ? "«»" : "";
    }

    return endings.length ? "" : token;
  });
}

function normalize(text: string) {
  return maskLiterals(text)
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/(?:,\s*)?\b(?:por\s+favor|please)\b,?/g, " ")
    .replace(/\s+/g, " ")
    .replace(/¿ /g, "¿")
    .replace(/ +([.!?])/g, "$1")
    .trim();
}

const bidTopic =
  /\b(?:ofertas?|licitacion(?:es)?|viabilidad|ofertar|postular|participar)\b/;
const participationDecision =
  /\b(?:conviene|vale la pena|es viable|participamos|postulamos|ofertamos|presentamos una oferta)\b/;
const bidAdvice =
  /\b(?:debo|debemos|deberia(?:mos)?|puedo|podemos|recomiendas?|recomendarias?|aconseja(?:ria)?s?|sugieres?|sugeririas?|evaluar? si) (?:que (?:(?:yo|nosotros|la empresa) )?)?(?:(?:particip|postul|ofert)(?:ar|e|emos|en)|present(?:ar|e|emos|en) una oferta)\b/;
const draft =
  /^(?:(?:el|un|mi|este) (?:\w+ )?|(?:primer|nuevo|segundo) )?(?:borrador (?:\w+ )?|documento editable )/;
const sourcedDraft = `${draft.source}(?:${sourcePrefix} )?`;
const bidPurpose = "para (?:poder )?";
const draftOf = new RegExp(
  `${sourcedDraft}(?:de |${bidPurpose}(?:presentar )?)`,
);
const participationDraft = new RegExp(
  String.raw`${sourcedDraft}${bidPurpose}(?:postular|participar|ofertar)\b`,
);
const bidSubject =
  /^(?:la |mi |esta |una |nuestra )?(?:oferta|licitacion|viabilidad)\b/;

const assistance = /^(?:me )?ayuda(?:s|me|rias|r(?:me|nos)?)? a /;

function namesBid(action: string, output: string) {
  return (
    bidSubject.test(output.replace(draftOf, "")) ||
    (!bidReview.test(action) && participationDraft.test(output))
  );
}

function preparesBid({ action: phrase, kind }: Action) {
  const action = phrase
    .replace(assistance, "")
    .replace(/\ben (?:un |el |mi )?documento editable /, "");
  const direct = kind === "direct";
  const task = action.replace(bidAction, "");
  const output = direct ? task.replace(requestedComposition, "") : task;
  const wantsDraft = direct && draftOf.test(output);
  if (output === action && !wantsDraft) return false;

  return namesBid(action, output);
}

function mentionsDocument({ request, actions }: DocumentRequest) {
  return (
    documentSource.test(request) ||
    actions.some(({ action }) => destination.test(action))
  );
}

function needsTender(input: DocumentRequest) {
  const { request, actions } = input;
  if (participationDecision.test(request) || bidAdvice.test(request))
    return true;
  if (!bidTopic.test(request)) return false;

  return !mentionsDocument(input) || actions.some(preparesBid);
}

export function standaloneDocument(input: Input) {
  if (!input.artifact && !input.files.length) return false;

  const request = documentRequest(input.text);
  if (needsTender(request)) return false;

  return asksToRead(request) || asksForWrite(request);
}

export function documentMode(agent: AgentId, input: Input) {
  if (agent === "bob" && needsTender(documentRequest(input.text)))
    return "tender";

  return readOnlyDocument(input) ? "read" : "write";
}

const topic =
  /\b(?:sin|sobre|acerca del?|respecto (?:al?|del?)|en relacion con)\b/;
const accordingToDraft =
  /\bsegun (?:el |mi |este )?(?:borrador|mi documento|documento editable)\b/;
const exclusion =
  /\b(?:(?:no|sin)(?: (?:(?:us|cit|mencion|consult)(?:ar|es)|le(?:er|as)|resum(?:ir|as)|hacer referencia|segun)(?: nada)?)?|en (?:vez|lugar)|excluye|omite|ignora) (?:del? |al? )?/;
const excludedSource = new RegExp(
  `${exclusion.source}(?:tod[oa]s? )?${sourceNoun}`,
  "g",
);

function sourceOf(action: string) {
  const request = action.replace(excludedSource, "");
  const source = namedSource(request);
  if (source || request === action) return source;

  if (namedSource(action) === "attachment") return "draft";
}

function namedSource(request: string) {
  if (accordingToDraft.test(request)) return "draft";

  const [subject] = request.split(topic, 1);
  const source = (documentSource.test(subject) ? subject : request).replace(
    /\b(?:crear|generar|preparar|redactar) un documento\b/g,
    "",
  );
  const withoutDraft = source.replace(
    /\b(?:borrador|mi documento|documento editable)\b/g,
    "",
  );
  if (documentSource.test(withoutDraft)) return "attachment";
  if (withoutDraft !== source) return "draft";
}

export function draftIsSource(text: string) {
  return sourceOf(normalize(text)) === "draft";
}

export function readOnlyDocument({ text }: Pick<Input, "text" | "artifact">) {
  const input = documentRequest(text);
  const { request } = input;
  const scopes = request.split(restriction).slice(1);
  if (
    preserveDraft.test(request) ||
    scopes.some((scope) => wholeDraft.test(scope))
  )
    return true;

  const read = scopes.length > 0 || asksForInformation(input);

  return read && !asksForWrite(input);
}
