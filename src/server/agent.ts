import { RunTrace } from "./trace";
import type { AgentProfile } from "../profile";
import type { Budget } from "./live";
import { toBody, toContent } from "./document-content";
import { bodyFromText } from "../shared/univer";
import type {
  Artifact,
  DocumentText,
  Draft,
  Update,
  Citation,
  Message,
} from "../shared/contracts";
export type Input = {
  recovered?: boolean;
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
function echo(input: Input, profile: AgentProfile, emit: Emit): Result {
  const file = input.files.at(-1);
  const quote = file?.pages[0]?.trim().slice(0, 300);
  if (file && quote) emit({ type: "activity", label: "Leyendo " + file.name });
  const refs = file && quote ? [{ attachmentId: file.id, page: 1, quote }] : [];
  const draft = sampleDraft(input, quote || input.text);
  const text = draft
    ? "Borrador de prueba guardado."
    : profile.name + " · Modo de prueba · " + (quote || input.text);
  return { text, draft, refs };
}
async function demoResult(
  input: Input,
  profile: AgentProfile,
  signal: AbortSignal,
  emit: Emit,
): Promise<Result> {
  const scripted =
    !documentRequest.test(input.text) &&
    (await profile.demo?.(input, signal, emit));
  return scripted
    ? {
        ...scripted,
        text: profile.name + " · Modo de prueba · " + scripted.text,
      }
    : echo(input, profile, emit);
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
