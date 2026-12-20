"use client";
import { createContext, useContext, useState } from "react";
import { MoonIcon, SunIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { themeCookie } from "./theme-cookie";

const Theme = createContext({ dark: false, toggle: () => {} });

// The root layout reads the cookie, so the first paint already has the class.
export function ThemeProvider({
  dark: initial,
  children,
}: {
  dark: boolean;
  children: React.ReactNode;
}) {
  const [dark, setDark] = useState(initial);
  function toggle() {
    const next = !dark;
    document.documentElement.classList.toggle("dark", next);
    document.cookie = `${themeCookie}=${next ? "dark" : "light"}; path=/; max-age=31536000; samesite=lax`;
    setDark(next);
  }
  return <Theme value={{ dark, toggle }}>{children}</Theme>;
}

export function ThemeToggle() {
  const { dark, toggle } = useContext(Theme);
  const label = dark ? "Modo claro" : "Modo oscuro";
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={label}
      title={label}
      onClick={toggle}
    >
      {dark ? <SunIcon /> : <MoonIcon />}
    </Button>
  );
}
