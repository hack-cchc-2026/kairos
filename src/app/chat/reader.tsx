import type { ReactNode } from "react";
import { pageKey } from "@/shared/contracts";
import type { Section, WorkspaceDocument } from "@/workspace/model";
import { Separator } from "@/components/ui/separator";
import { CitedPage } from "./ficha";
import { sectionId } from "./shell";

export const metaLine = ({ meta, source }: WorkspaceDocument) =>
  source ? meta + " · Solo lectura" : meta;

// A document that has no editor: its title, what it is, then one heading per
// section with its text and a button per Cita. `children` sits above the
// sections, for the action the document offers.
export function Reader({
  document,
  sections,
  pages,
  children,
}: {
  document: WorkspaceDocument;
  sections: Section[];
  pages: Record<string, string>;
  children?: ReactNode;
}) {
  return (
    <article className="reader">
      <div className="title">
        <h1>{document.title}</h1>
        <span>{metaLine(document)}</span>
      </div>
      <Separator />
      {children}
      <div className="body">
        {sections.map((section) => (
          <section key={section.id} id={sectionId(document.id, section.id)}>
            <h2>{section.title}</h2>
            {section.body && <p>{section.body}</p>}
            {section.passages.length > 0 && (
              <div className="cites">
                {section.passages.map(({ source }) => (
                  <CitedPage
                    key={pageKey(source) + source.quote}
                    source={source}
                    text={pages[pageKey(source)]}
                  />
                ))}
              </div>
            )}
          </section>
        ))}
      </div>
    </article>
  );
}
