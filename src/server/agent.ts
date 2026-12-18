import { RunTrace } from "./trace";
import type { AgentProfile } from "../profile";
import type {
  Artifact,
  DocumentText,
  Draft,
  Update,
  Citation,
  Message,
} from "../shared/contracts";
export type Input = {
  summary?: string;
  accountNotes?: string;
  text: string;
  history: Pick<Message, "role" | "text">[];
  files: DocumentText[];
  artifact: Artifact | null;
};
export type Emit = (event: Update) => void;
export type Result = {
  text: string;
  draft?: Draft;
  refs: Citation[];
  usage?: { input: number; output: number };
};
function sampleDraft(input: Input, body: string) {
  if (input.artifact)
    return {
      title: input.artifact.title,
      body: input.artifact.body + "\n" + input.text,
    };
  if (/borrador|draft/i.test(input.text)) return { title: "Borrador", body };
}
async function demo(
  input: Input,
  signal: AbortSignal,
  emit: Emit,
): Promise<Result> {
  const file = input.files.at(-1);
  const quote = file?.pages[0]?.trim().slice(0, 300);
  if (file && quote) emit({ type: "activity", label: "Leyendo " + file.name });
  const refs = file && quote ? [{ attachmentId: file.id, page: 1, quote }] : [];
  const draft = sampleDraft(input, quote || input.text);
  const text = draft
    ? "Borrador de prueba guardado."
    : "Modo de prueba · " + (quote || input.text);
  for (const word of text.match(/\S+\s*/g) ?? []) {
    signal.throwIfAborted();
    emit({ type: "delta", text: word });
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  return { text, draft, refs };
}
export async function runTurn(
  input: Input,
  profile: AgentProfile,
  signal: AbortSignal,
  emit: Emit,
  mode: string,
  trace = new RunTrace(crypto.randomUUID(), process.env.OPENAI_MODEL ?? mode),
) {
  if (mode === "demo")
    return trace.step("demo", () => demo(input, signal, emit));
  const { invoke } = await import("./model");
  return invoke(input, profile, signal, emit, trace);
}
