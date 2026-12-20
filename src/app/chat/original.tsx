import { pageKey } from "@/shared/contracts";
import type { View, WorkspaceDocument } from "@/workspace/model";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CitedPage } from "./ficha";
import { originalPath } from "./network";
import { metaLine, Reader } from "./reader";
import { sectionId, type Landing } from "./shell";

type OriginalView = Extract<View, { kind: "original" }>;

const touch = "min-h-11";

function citedPage(
  id: string,
  pages: OriginalView["pages"],
  landing: Landing | null,
) {
  if (landing?.place.document !== id) return pages[0];
  return (
    pages.find(({ section }) => section.id === landing.place.section) ??
    pages[0]
  );
}

export function OriginalPdf({
  document,
  view,
  texts,
  landing,
  open,
}: {
  document: WorkspaceDocument;
  view: OriginalView;
  texts: Record<string, string>;
  landing: Landing | null;
  open: (section: string) => void;
}) {
  const { original, pages } = view;

  if (!original)
    return (
      <Reader
        document={document}
        sections={pages.map(({ section }) => section)}
        pages={texts}
      >
        <Alert role="note">
          <AlertDescription>
            El original de este PDF no se conservó, por eso solo ves el texto de
            las páginas citadas.
          </AlertDescription>
        </Alert>
      </Reader>
    );

  const shown = citedPage(document.id, pages, landing);
  const page = shown ? shown.number : 1;
  const download = originalPath(original);
  const inline = download + "/view#page=" + page;

  return (
    <article className="reader original">
      <div className="title">
        <h1>{document.title}</h1>
        <span>{metaLine(document)}</span>
      </div>
      <div className="mb-3 flex flex-wrap gap-2">
        <Button variant="outline" size="sm" className={touch} asChild>
          <a download href={download}>
            Descargar original
          </a>
        </Button>
        <Button variant="outline" size="sm" className={touch} asChild>
          <a href={inline} target="_blank" rel="noopener noreferrer">
            Abrir en una pestaña nueva
          </a>
        </Button>
      </div>
      <iframe
        key={landing?.count}
        id={shown && sectionId(document.id, shown.section.id)}
        title={"PDF original: " + document.title}
        src={inline + "&navpanes=0&view=FitH"}
        className="h-[75dvh] min-h-96 w-full scroll-mt-6 rounded-lg border bg-muted"
      />
      <div className="body">
        {pages.map(({ number, section }) => (
          <section key={section.id}>
            <h2>{section.title}</h2>
            <div className="cites">
              <Button
                variant="outline"
                size="sm"
                className={touch}
                onClick={() => open(section.id)}
              >
                {"Ir a la página " + number}
              </Button>
              {section.passages.map(({ source }) => (
                <CitedPage
                  key={pageKey(source) + source.quote}
                  source={source}
                  text={texts[pageKey(source)]}
                />
              ))}
            </div>
          </section>
        ))}
      </div>
    </article>
  );
}
