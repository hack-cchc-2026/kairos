import { pageKey, type Ficha, type Source } from "@/shared/contracts";
import { slug } from "@/workspace/common";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  excerpt,
  fichaSections,
  roleLabels,
  statusLabel,
  type Phase,
  type Row,
} from "./ficha-view";
import { sectionId } from "./shell";

// A Cita as a button that opens its page with the quote marked.
export function CitedPage({
  source,
  text,
}: {
  source: Source;
  text: string | undefined;
}) {
  const marked = text === undefined ? null : excerpt(text, source.quote);

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="min-h-11 max-w-full sm:min-h-0"
        >
          <span className="truncate">{source.name}</span>
          <span className="shrink-0">· pág. {source.page}</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {source.name} · pág. {source.page}
          </DialogTitle>
          <DialogDescription>{source.quote}</DialogDescription>
        </DialogHeader>
        {marked && (
          <p className="max-h-[60vh] overflow-y-auto text-sm whitespace-pre-wrap">
            {marked.before}
            <mark>{marked.quote}</mark>
            {marked.after}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Datum({ row, pages }: { row: Row; pages: Ficha["pages"] }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-1 py-2 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-4">
      <dt className="text-sm text-muted-foreground">{row.label}</dt>
      <dd className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1">
        {row.shown.kind === "pending" ? (
          <span>
            <span className="font-medium">
              Pendiente · {roleLabels[row.shown.role]}
            </span>
            <span className="block text-sm text-muted-foreground">
              {row.shown.reason}
            </span>
          </span>
        ) : (
          <span className="whitespace-pre-wrap">
            {row.shown.text}
            {row.shown.kind === "confirmed" && (
              <span className="block text-sm text-muted-foreground">
                Confirmado por Abastecimiento
              </span>
            )}
          </span>
        )}
        {row.sources.length > 0 && (
          <span className="flex min-w-0 flex-wrap gap-2">
            {row.sources.map((source) => (
              <CitedPage
                key={pageKey(source)}
                source={source}
                text={pages[pageKey(source)]}
              />
            ))}
          </span>
        )}
      </dd>
    </div>
  );
}

export function FichaView({
  ficha,
  hideReviewLink = false,
  phase,
}: {
  ficha: Ficha;
  hideReviewLink?: boolean;
  phase?: Phase;
}) {
  return (
    <div className="grid gap-6">
      <p className="text-sm text-muted-foreground">
        {statusLabel(ficha.status, phase)}
      </p>
      {!hideReviewLink && ficha.amountReview && (
        <Button
          asChild
          variant="outline"
          className="min-h-11 justify-self-start"
        >
          <a href={"/chat/review?id=" + ficha.amountReview.conversationId}>
            Revisión final
          </a>
        </Button>
      )}
      {fichaSections(ficha).map((section) => (
        <section
          key={section.title}
          id={sectionId("ficha", slug(section.title))}
          className="grid gap-1"
        >
          <h2 className="font-semibold">{section.title}</h2>
          {section.rows.length ? (
            <dl className="divide-y">
              {section.rows.map((row) => (
                <Datum key={row.label} row={row} pages={ficha.pages} />
              ))}
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">Sin datos todavía.</p>
          )}
        </section>
      ))}
    </div>
  );
}
