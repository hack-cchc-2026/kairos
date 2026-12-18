import type { Thread, Source } from "@/shared/contracts";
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
import { Empty, EmptyTitle } from "@/components/ui/empty";
function Reference({ source }: { source: Source }) {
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
      </DialogContent>
    </Dialog>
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
export function Messages({
  thread,
  pending,
  activity,
  reply,
}: {
  thread: Thread;
  pending: string;
  activity: string;
  reply: string;
}) {
  if (!thread.messages.length && !pending)
    return (
      <Empty>
        <EmptyTitle>¿En qué te puedo ayudar?</EmptyTitle>
      </Empty>
    );
  return (
    <MessageScrollerProvider autoScroll>
      <MessageScroller>
        <MessageScrollerViewport>
          <MessageScrollerContent>
            {thread.messages.map((m) => {
              const user = m.role === "user";
              return (
                <MessageScrollerItem key={m.id} messageId={m.id}>
                  <Message align={user ? "end" : "start"}>
                    <MessageContent>
                      {thread.files
                        .filter((f) => f.messageId === m.id)
                        .map((f, i) => (
                          <FileLabel key={i} name={f.name} />
                        ))}
                      <Bubble variant={user ? "default" : "ghost"}>
                        <BubbleContent className="whitespace-pre-wrap">
                          {m.text}
                        </BubbleContent>
                      </Bubble>
                      {m.sources.map((source, i) => (
                        <Reference key={i} source={source} />
                      ))}
                    </MessageContent>
                  </Message>
                </MessageScrollerItem>
              );
            })}
            {pending && (
              <MessageScrollerItem messageId="pending">
                <Message align="end">
                  <Bubble>
                    <BubbleContent>{pending}</BubbleContent>
                  </Bubble>
                </Message>
                <Trace role="status">
                  <TraceLine status="running">
                    <TraceTitle>{activity}</TraceTitle>
                  </TraceLine>
                </Trace>
                <Message>
                  <Bubble variant="ghost">
                    <BubbleContent className="whitespace-pre-wrap">
                      {reply}
                    </BubbleContent>
                  </Bubble>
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
