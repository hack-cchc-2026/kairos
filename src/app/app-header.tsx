import type { ReactNode } from "react";
import { ThemeToggle } from "./theme";

// The header every signed-in screen shares. `start` holds the screen's own
// title; `children` adds controls after the theme toggle.
export function AppHeader({
  start,
  children,
}: {
  start: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="top">
      <div>{start}</div>
      <div className="utilities">
        <ThemeToggle />
        {children}
      </div>
    </header>
  );
}
