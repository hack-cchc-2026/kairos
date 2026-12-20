import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { describe, expect, it, vi } from "vitest";
import { signUpOpen } from "../src/server/sign-up";
import { LoginForm } from "../src/app/login/login-form";
import { HeroSignIn } from "../src/app/hero-sign-in";

describe("public registration", () => {
  it.each([
    "http://localhost:3000",
    "http://127.0.0.1:3411",
    "http://[::1]:3000",
  ])("stays open on the loopback origin %s", (url) => {
    expect(signUpOpen(url)).toBe(true);
  });

  it.each([
    undefined,
    "",
    "not a url",
    "https://bob-platform.up.railway.app",
    "http://localhost.example.com",
    "http://127.0.0.1.nip.io",
    "http://192.168.1.10:3000",
  ])("fails closed for %s", (url) => {
    expect(signUpOpen(url)).toBe(false);
  });
});

const router = {
  back: vi.fn(),
  forward: vi.fn(),
  refresh: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
  prefetch: vi.fn(),
  bfcacheId: "test",
};
const inRouter = (element: ReturnType<typeof createElement>) =>
  renderToStaticMarkup(
    createElement(AppRouterContext.Provider, { value: router }, element),
  );

describe("the login page", () => {
  const html = (signUp: boolean) =>
    inRouter(createElement(LoginForm, { signUp }));

  it("offers only sign-in when registration is closed", () => {
    const page = html(false);
    expect(page).toContain("Iniciar sesión");
    expect(page).not.toContain("Crear cuenta");
  });

  it("offers registration on a loopback origin", () => {
    expect(html(true)).toContain("Crear cuenta");
  });

  it("is headed by its own h1", () => {
    expect(html(false)).toMatch(/<h1[^>]*>Iniciar sesión<\/h1>/);
  });
});

describe("the sign-in form on the public page", () => {
  const html = (signUp: boolean) =>
    inRouter(createElement(HeroSignIn, { signUp }));

  it("asks for the email and password and signs in", () => {
    const page = html(false);
    expect(page).toContain("Correo electrónico");
    expect(page).toContain("Contraseña");
    expect(page).toMatch(/<button[^>]*type="submit"[^>]*>Iniciar sesión</);
  });

  it("leaves the story's opening line as the page's only h1", () => {
    const page = html(false);
    expect(page).not.toContain("<h1");
    expect(page).toMatch(/<h2[^>]*>Iniciar sesión<\/h2>/);
  });

  it("names the form by its heading", () => {
    const page = html(false);
    const id = page.match(/<h2[^>]*id="([^"]+)"/)?.[1];
    expect(id).toBeDefined();
    expect(page).toContain(`aria-labelledby="${id}"`);
  });

  it("follows the registration rule of the deployment", () => {
    expect(html(false)).not.toContain("Crear cuenta");
    expect(html(true)).toContain("Crear cuenta");
  });
});
