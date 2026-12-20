import "./globals.css";
import "./shell.css";
import { cookies } from "next/headers";
import { ThemeProvider } from "./theme";
import { isDark, themeCookie } from "./theme-cookie";
export const metadata = { title: "bob-platform" };
export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  const dark = isDark((await cookies()).get(themeCookie)?.value);
  return (
    <html lang="es" className={dark ? "dark" : undefined}>
      <body>
        <ThemeProvider dark={dark}>{children}</ThemeProvider>
      </body>
    </html>
  );
}
