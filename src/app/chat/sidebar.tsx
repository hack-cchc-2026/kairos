import { useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";

const narrow = "(max-width: 1099px)";
function watchWidth(change: () => void) {
  const query = matchMedia(narrow);
  query.addEventListener("change", change);
  return () => query.removeEventListener("change", change);
}

// A phone drawer starts closed regardless of the desktop column preference.
export function useSidebar(reading: boolean, endReading: () => void) {
  const drawer = useSyncExternalStore(
    watchWidth,
    () => matchMedia(narrow).matches,
    () => false,
  );
  const trigger = useRef<HTMLButtonElement>(null);
  const [column, setColumn] = useState(true);
  const [sheet, setSheet] = useState(false);
  const open = drawer ? sheet : column && !reading;
  function toggle() {
    if (drawer) setSheet(!sheet);
    else {
      endReading();
      setColumn(!open);
    }
  }
  return { drawer, open, trigger, toggle, close: () => setSheet(false) };
}

type SidebarState = ReturnType<typeof useSidebar>;

export function Sidebar({
  state,
  title,
  children,
}: {
  state: SidebarState;
  title: string;
  children: ReactNode;
}) {
  if (!state.drawer)
    return state.open ? (
      <aside className="plan" aria-label="Plan y documentos">
        {children}
      </aside>
    ) : null;

  return (
    <Sheet open={state.open} onOpenChange={state.close}>
      <SheetContent
        side="left"
        showCloseButton={false}
        className="projectSheet"
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          state.trigger.current?.focus();
        }}
      >
        <div className="drawerTitle">
          <SheetTitle>{title}</SheetTitle>
          <SheetClose asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Cerrar plan"
              title="Ocultar menú"
            >
              <XIcon />
            </Button>
          </SheetClose>
        </div>
        <SheetDescription className="sr-only">
          Plan de trabajo, documentos y cuenta
        </SheetDescription>
        {children}
      </SheetContent>
    </Sheet>
  );
}
