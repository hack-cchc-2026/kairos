import { useId, useContext, createContext } from "react";
import { Button } from "@/components/ui/button";
import type { TechnicalView } from "@/server/technical-store";

import { isPending } from "@/tenders/costing";
export const SourceContext = createContext({
  active: "",
  show: (id: string) => {
    void id;
  },
});
type Source = TechnicalView["clauses"][number]["source"];

export function Reference({ source }: { source: Source }) {
  const id = useId();
  const { active, show } = useContext(SourceContext);
  const open = active === id;
  if (!source)
    return (
      <span className="text-xs text-muted-foreground">
        Sin fuente disponible
      </span>
    );
  const page = source.page ? " · pág. " + source.page : "";
  return (
    <div
      className="relative min-w-0"
      // Only a real mouse hovers. A tap fires compatibility mouse events, and a
      // layout shift after it would close the viewer the tap just opened.
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse") show("");
      }}
      onBlur={() => show("")}
    >
      <Button
        variant="link"
        className="min-h-11 max-w-full px-0"
        aria-describedby={open ? id : undefined}
        onFocus={() => show(id)}
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse") show(id);
        }}
        onClick={() => show(id)}
      >
        <span className="truncate">{source.label}</span>
        {page}
      </Button>
      {open && (
        <div
          id={id}
          role="tooltip"
          className="absolute top-full left-0 z-10 max-h-48 w-full overflow-y-auto rounded-lg border bg-popover p-3 text-popover-foreground shadow-md"
        >
          <p className="mb-1 break-words">
            {source.label}
            {page}
          </p>
          <mark className="whitespace-pre-wrap">{source.quote}</mark>
        </div>
      )}
    </div>
  );
}
export function Antecedents({
  previous,
}: {
  previous: TechnicalView["previous"];
}) {
  return (
    <section className="grid gap-2">
      <h3 className="font-semibold">Licitación anterior</h3>
      <p className="text-muted-foreground">
        Estos textos son antecedentes. Rige el Requerimiento vigente.
      </p>
      {previous.map((entry, index) => (
        <article key={index} className="border-t pt-2">
          <h4 className="font-medium">
            {!isPending(entry.title) ? entry.title : "Título pendiente"}
          </h4>
          <p>
            {!isPending(entry.text) ? entry.text : entry.text.pending.reason}
          </p>
          <Reference source={entry.source} />
        </article>
      ))}
    </section>
  );
}
