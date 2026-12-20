import { useEffect, useRef } from "react";
import {
  Maximize2Icon,
  Minimize2Icon,
  PanelLeftCloseIcon,
  XIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Tab as Entry } from "./documents";

export type OpenTab = { id: string; tab: Entry };

function Tab({
  id,
  tab: { title, icon: Icon },
  disabled,
  closeDisabled,
  close,
}: {
  id: string;
  tab: Entry;
  disabled: boolean;
  closeDisabled: boolean;
  close: () => void;
}) {
  return (
    <div className="tab">
      <TabsTrigger value={id} disabled={disabled}>
        <Icon aria-hidden />
        {title}
      </TabsTrigger>
      <Button
        variant="ghost"
        size="icon"
        aria-label={"Cerrar " + title}
        title={"Cerrar " + title}
        disabled={closeDisabled}
        onClick={close}
      >
        <XIcon />
      </Button>
    </div>
  );
}

// The open tabs, "Cerrar todos los documentos" and reading mode. While the
// workspace is locked only the selected tab stays reachable.
export function Strip({
  open,
  selected,
  locked,
  reading,
  close,
  closeAll,
  toggleReading,
}: {
  open: OpenTab[];
  selected: string | null;
  locked: boolean;
  reading: boolean;
  close: (id: string) => void;
  closeAll: () => void;
  toggleReading: () => void;
}) {
  const expand = reading ? "Salir de lectura" : "Ampliar documento";
  const list = useRef<HTMLDivElement>(null);
  // The chosen tab scrolls into the strip, as on a phone it may sit past the edge.
  useEffect(() => {
    list.current
      ?.querySelector('[data-state="active"]')
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [selected]);
  return (
    <div className="strip">
      <TabsList ref={list} className="tabs" aria-label="Documentos">
        {open.map(({ id, tab }) => (
          <Tab
            key={id}
            id={id}
            tab={tab}
            disabled={locked && id !== selected}
            closeDisabled={locked}
            close={() => close(id)}
          />
        ))}
      </TabsList>
      {open.length > 1 && (
        <Button
          variant="ghost"
          size="icon"
          aria-label="Cerrar todos los documentos"
          title="Cerrar todos los documentos"
          disabled={locked}
          onClick={closeAll}
        >
          <PanelLeftCloseIcon />
        </Button>
      )}
      <Button
        variant="ghost"
        size="icon"
        className="expand"
        aria-label={expand}
        title={expand}
        onClick={toggleReading}
      >
        {reading ? <Minimize2Icon /> : <Maximize2Icon />}
      </Button>
    </div>
  );
}
