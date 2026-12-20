import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PublicHeader } from "../src/app/public-header";

const render = (signedIn: boolean) =>
  renderToStaticMarkup(createElement(PublicHeader, { signedIn }));

describe("the public header", () => {
  it("offers a visitor no sign-in link, since the form is in the hero", () => {
    const html = render(false);
    expect(html).not.toContain("<a ");
    expect(html).not.toContain("Iniciar sesión");
    expect(html).not.toContain("Abrir agente");
  });

  it("opens the agent for a signed-in person", () => {
    const html = render(true);
    expect(html).toMatch(/<a [^>]*href="\/chat"[^>]*>Abrir agente<\/a>/);
    expect(html).not.toContain("Iniciar sesión");
  });

  it("presents Kai/Bob by Kairos with the logo that fits each theme", () => {
    const html = render(false);
    expect(html.replace(/<[^>]+>/g, "")).toContain("Kai/Bob by");
    const logos = [...html.matchAll(/<img [^>]*>/g)].map(([tag]) => tag);
    expect(logos).toHaveLength(2);
    const [light, dark] = logos;
    expect(light).toContain("kairos-black.png");
    expect(light).toContain("dark:hidden");
    expect(dark).toContain("kairos-blanco-color.png");
    expect(dark).toMatch(/class="hidden [^"]*\bdark:block\b/);
    for (const logo of logos) expect(logo).toContain('alt="Kairos"');
  });
});
