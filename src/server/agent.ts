import { RunTrace } from "./trace";
import type { AgentProfile } from "../profile";
import type { Budget } from "./live";
import { documentMode, draftIsSource } from "./document-intent";
import type { ReferenceCode } from "../tenders/reference-tenders";
import { toBody, toContent } from "./document-content";
import { bodyFromText, plainText } from "../shared/univer";
import type {
  Artifact,
  DocumentText,
  Draft,
  Update,
  Citation,
  Message,
} from "../shared/contracts";
export type Input = {
  recovered?: { by: "choice"; code: ReferenceCode } | { by: "wording" };
  runId?: string;
  conversationId: string;
  ownerId: string;
  summary?: string;
  accountNotes?: string;
  text: string;
  history: Pick<Message, "role" | "text">[];
  files: DocumentText[];
  recentCitations?: Citation[];
  artifact: Artifact | null;
};
export type Emit = (event: Update) => void;
export type Result = {
  text: string;
  draft?: Draft;
  refs: Citation[];
};
const documentRequest = /\bdocumento editable\b/i;
const paragraphsOf = (text: string) =>
  toContent(bodyFromText(text)).map(({ runs }) => ({ runs }));
function sampleDraft(input: Input, text: string): Draft | undefined {
  const base = input.artifact;

  if (base)
    return {
      title: base.title,
      document: toBody(
        [...toContent(base.document), ...paragraphsOf(input.text)],
        base.document,
      ),
    };
  if (/borrador|draft/i.test(input.text) || documentRequest.test(input.text))
    return { title: "Borrador", document: toBody(paragraphsOf(text)) };
}
const excerpt = (text: string) => text.trim().slice(0, 300);

function draftExcerpt(artifact: Artifact | null): Result {
  if (!artifact) return { text: "Aún no hay un borrador.", refs: [] };

  const text = excerpt(plainText(artifact.document));
  return { text: text || "El borrador está vacío.", refs: [] };
}

function attachmentExcerpt(input: Input, emit: Emit): Result {
  const file = input.files.at(-1);
  const quote = excerpt(file?.pages[0] ?? "");
  if (!file || !quote) return { text: input.text, refs: [] };

  emit({ type: "activity", label: "Leyendo " + file.name });
  return { text: quote, refs: [{ attachmentId: file.id, page: 1, quote }] };
}

function echo(
  input: Input,
  profile: AgentProfile,
  emit: Emit,
  readOnly: boolean,
): Result {
  const source =
    readOnly && draftIsSource(input.text)
      ? draftExcerpt(input.artifact)
      : attachmentExcerpt(input, emit);
  const draft = readOnly ? undefined : sampleDraft(input, source.text);
  const text = draft
    ? "Borrador de prueba guardado."
    : profile.name + " · Modo de prueba · " + source.text;
  return { text, draft, refs: source.refs };
}
async function demoResult(
  input: Input,
  profile: AgentProfile,
  signal: AbortSignal,
  emit: Emit,
): Promise<Result> {
  const mode = documentMode(profile.id, input);
  const scripted =
    (mode === "tender" || !documentRequest.test(input.text)) &&
    (await profile.demo?.(input, signal, emit));
  return scripted
    ? {
        ...scripted,
        text: profile.name + " · Modo de prueba · " + scripted.text,
      }
    : echo(input, profile, emit, mode !== "write");
}
async function streamWords(text: string, signal: AbortSignal, emit: Emit) {
  for (const word of text.match(/\S+\s*/g) ?? []) {
    signal.throwIfAborted();
    emit({ type: "delta", text: word });
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}
async function demo(
  input: Input,
  profile: AgentProfile,
  signal: AbortSignal,
  emit: Emit,
): Promise<Result> {
  const result = await demoResult(input, profile, signal, emit);
  await streamWords(result.text, signal, emit);
  return result;
}
async function directCommand(
  profile: AgentProfile,
  input: Input,
  signal: AbortSignal,
  emit: Emit,
) {
  signal.throwIfAborted();
  const result = await profile.command?.(input, signal, emit);
  if (result) emit({ type: "delta", text: result.text });
  return result;
}

export async function runTurn(
  input: Input,
  profile: AgentProfile,
  signal: AbortSignal,
  emit: Emit,
  mode: string,
  trace = new RunTrace(
    crypto.randomUUID(),
    profile.id,
    process.env.OPENAI_MODEL ?? mode,
  ),
  budget?: Budget,
): Promise<Result> {
  const command = await directCommand(profile, input, signal, emit);
  if (command) return command;
  if (mode === "demo")
    return trace.step(profile.id, "demo", () =>
      demo(input, profile, signal, emit),
    );
  const { invoke } = await import("./model");
  return invoke(input, profile, signal, emit, trace, budget);
}
