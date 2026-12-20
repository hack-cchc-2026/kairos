import { isPdfName, type Thread, type Source } from "@/shared/contracts";
import type { Original } from "@/workspace/model";
import { keptOriginal, pdfOriginals } from "@/workspace/common";
import {
  MessageScroller,
  MessageScrollerProvider,
  MessageScrollerViewport,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerButton,
} from "@/components/ui/message-scroller";
import { Message, MessageContent } from "@/components/ui/message";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import {
  Attachment,
  AttachmentContent,
  AttachmentTitle,
} from "@/components/ui/attachment";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Trace, TraceTitle, TraceLine } from "@/components/ui/trace";
import { originalPath } from "./network";
import type { PendingTurn } from "./turns";
import { progressLabel } from "./progress";
import { answerText } from "./management-table";
import { Reply } from "./reply";
import type { Agent } from "./sides";

export function Reference({
  source,
  original,
}: {
  source: Source;
  original?: Original;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          {source.name} · pág. {source.page}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {source.name} · pág. {source.page}
          </DialogTitle>
          <DialogDescription>{source.quote}</DialogDescription>
        </DialogHeader>
        {original && (
          <Button variant="outline" className="min-h-11" asChild>
            <a
              href={originalPath(original) + "/view#page=" + source.page}
              target="_blank"
              rel="noopener noreferrer"
            >
              Ver en el PDF original
            </a>
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
function SavedFile({ file }: { file: Thread["files"][number] }) {
  const { name } = file;
  const kept = keptOriginal(file);
  if (!kept) return <FileLabel name={name} />;
  const path = originalPath(kept.original);
  return (
    <div className="flex max-w-full flex-wrap items-center gap-1">
      <FileLabel name={name} />
      {isPdfName(name) && (
        <Button variant="link" size="sm" className="min-h-11" asChild>
          <a
            href={path + "/view"}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={"Ver original de " + name}
          >
            Ver original
          </a>
        </Button>
      )}
      <Button variant="link" size="sm" className="min-h-11" asChild>
        <a download href={path} aria-label={"Descargar original de " + name}>
          Descargar original
        </a>
      </Button>
    </div>
  );
}
export function FileLabel({ name }: { name: string }) {
  return (
    <Attachment size="sm">
      <AttachmentContent>
        <AttachmentTitle>{name}</AttachmentTitle>
      </AttachmentContent>
    </Attachment>
  );
}

function replyText(agent: Agent, text: string, streaming = false) {
  const byline = agent + " · ";
  const prefix = byline + "Modo de prueba · ";
  if (text.startsWith(prefix)) return answerText(text.slice(byline.length));
  if (streaming && prefix.startsWith(text)) return "";
  return answerText(text);
}

export function Messages({
  agent,
  thread,
  pending,
  activity,
  reply,
}: {
  agent: Agent;
  thread: Thread;
  pending: PendingTurn;
  activity: string;
  reply: string;
}) {
  if (!thread.messages.length && !pending) return null;
  const originals = pdfOriginals(thread.files);
  return (
    <MessageScrollerProvider autoScroll>
      <MessageScroller>
        <MessageScrollerViewport>
          <MessageScrollerContent>
            {thread.messages.map((m) => {
              const user = m.role === "user";
              return (
                <MessageScrollerItem key={m.id} messageId={m.id}>
                  <Message
                    role="group"
                    aria-label={user ? "Tú" : agent}
                    align={user ? "end" : "start"}
                  >
                    <MessageContent>
                      {thread.files
                        .filter((f) => f.messageId === m.id)
                        .map((f, i) => (
                          <SavedFile key={i} file={f} />
                        ))}
                      {user ? (
                        <Bubble variant="secondary">
                          <BubbleContent className="whitespace-pre-wrap">
                            {m.text}
                          </BubbleContent>
                        </Bubble>
                      ) : (
                        <Bubble variant="ghost">
                          <Reply text={replyText(agent, m.text)} />
                        </Bubble>
                      )}
                      {m.sources.map((source, i) => (
                        <Reference
                          key={i}
                          source={source}
                          original={originals.get(source.attachmentId)}
                        />
                      ))}
                    </MessageContent>
                  </Message>
                </MessageScrollerItem>
              );
            })}
            {pending && (
              <MessageScrollerItem messageId="pending">
                {pending.kind === "sending" && (
                  <Message role="group" aria-label="Tú" align="end">
                    <Bubble variant="secondary">
                      <BubbleContent>{pending.text}</BubbleContent>
                    </Bubble>
                  </Message>
                )}
                <Trace role="status">
                  <TraceLine status="running">
                    <TraceTitle>
                      Progreso · {progressLabel(activity)}
                    </TraceTitle>
                  </TraceLine>
                </Trace>
                <Message role="group" aria-label={agent}>
                  <MessageContent>
                    <Bubble variant="ghost">
                      <Reply text={replyText(agent, reply, true)} />
                    </Bubble>
                  </MessageContent>
                </Message>
              </MessageScrollerItem>
            )}
          </MessageScrollerContent>
        </MessageScrollerViewport>
        <MessageScrollerButton />
      </MessageScroller>
    </MessageScrollerProvider>
  );
}
