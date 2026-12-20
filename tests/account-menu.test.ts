import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { describe, expect, it, vi } from "vitest";
import { AccountMenu } from "../src/app/chat/account";
import { Sheet } from "../src/components/ui/sheet";

const router = {
  push: vi.fn(),
  back: vi.fn(),
  forward: vi.fn(),
  refresh: vi.fn(),
  replace: vi.fn(),
  prefetch: vi.fn(),
  bfcacheId: "test",
};
const long =
  "Mantención de áreas verdes y limpieza de quebradas de la comuna durante 2027";
const items = [
  { id: "c1", title: "Aseo municipal" },
  { id: "c2", title: long },
];

const render = (agent: "KAI" | "Bob") =>
  renderToStaticMarkup(
    createElement(
      AppRouterContext.Provider,
      { value: router },
      createElement(
        Sheet,
        { open: true },
        createElement(AccountMenu, {
          agent,
          inHeader: true,
          summary: "",
          items,
        }),
      ),
    ),
  );

describe("the Cuenta sheet", () => {
  it("opens a new Licitación and received offers for the buyer", () => {
    const html = render("KAI");
    expect(html).toContain('alt="KAI"');
    expect(html).toContain("Comprador");
    expect(html).toContain("Nueva licitación");
    expect(html).toContain('href="/received"');
    expect(html).toContain("Ofertas recibidas");
    expect(html).not.toContain('href="/tenders"');
  });

  it("opens a new chat and the tender catalog for the supplier", () => {
    const html = render("Bob");
    expect(html).toContain('src="/agents/bob.png"');
    expect(html).toContain("Proveedor");
    expect(html).toContain("Nuevo chat");
    expect(html).toContain('href="/tenders"');
    expect(html).not.toContain('href="/received"');
  });

  it("links every saved conversation with its full title", () => {
    const html = render("Bob");
    for (const { id, title } of items) {
      expect(html).toContain(`href="/chat?id=${id}"`);
      expect(html).toContain(title);
    }
  });
});
