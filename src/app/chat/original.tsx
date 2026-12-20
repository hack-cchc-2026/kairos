import type { View, WorkspaceDocument } from "@/workspace/model";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { originalPath } from "./network";
import { Reader } from "./reader";
import { sectionId, type Landing } from "./shell";

type OriginalView = Extract<View, { kind: "original" }>;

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
}: {
  document: WorkspaceDocument;
  view: OriginalView;
  texts: Record<string, string>;
  landing: Landing | null;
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
  const inline = originalPath(original) + "/view#page=" + page;

  return (
    <iframe
      key={landing?.count}
      id={shown && sectionId(document.id, shown.section.id)}
      title={"PDF original: " + document.title}
      src={inline + "&navpanes=0&view=FitH"}
      className="size-full bg-muted"
    />
  );
}
