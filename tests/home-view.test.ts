import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { describe, expect, it, vi } from "vitest";
import {
  chatMode,
  closingLabel,
  homeSections,
  phaseLabels,
  unanswered,
} from "../src/app/chat/home-view";
import { Home } from "../src/app/chat/home";
import type { TenderSummary } from "../src/server/offer-thread";
import type { Listing } from "../src/workspace/model";

const listing = (overrides: Partial<Listing> = {}): Listing => ({
  conversationId: crypto.randomUUID(),
  title: "Servicio de limpieza de quebradas",
  entity: "Municipalidad de Ejemplo",
  code: null,
  phase: "preparing",
  closing: null,
  closed: false,
  ...overrides,
});

const tender = (overrides: Partial<TenderSummary> = {}): TenderSummary => ({
  id: crypto.randomUUID(),
  name: "Mantención de áreas verdes",
  buyer: "Municipalidad de Ejemplo",
  region: "Valparaíso",
  available: 12_000_000,
  closing: "2026-12-21T19:00:00.000Z",
  procedure: "LE",
  offer: null,
  ...overrides,
});

describe("the home's rules", () => {
  it("keeps the published tenders the supplier has not answered", () => {
    const open = tender();
    const answered = tender({
      offer: { conversationId: crypto.randomUUID(), status: "draft" },
    });
    expect(unanswered([open, answered])).toEqual([open]);
  });

  it("names each phase", () => {
    expect(phaseLabels).toEqual({
      preparing: "En preparación",
      reviewing: "En revisión final",
      published: "Publicada",
      sent: "Enviada",
    });
  });

  it("puts open listings under En curso and closed ones under Anteriores, in order", () => {
    const a = listing({ title: "A" });
    const b = listing({ title: "B", phase: "published", closed: true });
    const c = listing({ title: "C", phase: "reviewing" });
    expect(homeSections([a, b, c])).toEqual([
      { title: "En curso", listings: [a, c] },
      { title: "Anteriores", listings: [b] },
    ]);
  });

  it("leaves out a section with nothing in it", () => {
    const a = listing();
    expect(homeSections([a])).toEqual([{ title: "En curso", listings: [a] }]);
    expect(homeSections([])).toEqual([]);
  });

  it("dates the closing in Chile's time zone, whatever the server's", () => {
    expect(closingLabel("2026-12-21T19:00:00.000Z")).toBe(
      "21 dic 2026 · 16:00",
    );
    expect(closingLabel("2026-07-01T03:30:00.000Z")).toBe(
      "30 jun 2026 · 23:30",
    );
    expect(closingLabel(null)).toBeNull();
  });
});

describe("what /chat opens", () => {
  it("opens the home when the address names nothing", () => {
    expect(chatMode({})).toEqual({ kind: "home" });
    expect(chatMode({ id: "", new: "" })).toEqual({ kind: "home" });
  });

  it("opens a new conversation only when asked", () => {
    expect(chatMode({ new: "1" })).toEqual({ kind: "new", key: "1" });
  });

  it("opens the named conversation, even beside new", () => {
    const id = crypto.randomUUID();
    expect(chatMode({ id })).toEqual({ kind: "detail", id });
    expect(chatMode({ id, new: "1" })).toEqual({ kind: "detail", id });
  });

  it("ignores a repeated parameter", () => {
    expect(chatMode({ id: ["a", "b"] })).toEqual({ kind: "home" });
    expect(chatMode({ new: ["1", "2"] })).toEqual({ kind: "home" });
  });
});

describe("the home", () => {
  const router = {
    push: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    refresh: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
    bfcacheId: "test",
  };
  const html = (
    agent: "KAI" | "Bob",
    listings: Listing[],
    available: TenderSummary[] | null = agent === "Bob" ? [] : null,
  ) =>
    renderToStaticMarkup(
      createElement(
        AppRouterContext.Provider,
        { value: router },
        createElement(Home, { agent, listings, available }),
      ),
    );

  it("identifies the agent without repeating the role in the list header", () => {
    const kai = html("KAI", [listing()]);
    expect(kai).toContain('alt="KAI"');
    expect(kai).not.toContain(">KAI<");
    expect(kai).not.toContain("Comprador");
    expect(kai).toContain("<h1>Mis licitaciones</h1>");
    expect(kai).toContain('aria-label="Cuenta"');
    const bob = html("Bob", [listing()]);
    expect(bob).toContain("<b>Bob</b>");
    expect(bob).not.toContain("Proveedor");
    for (const home of [kai, bob]) expect(home).not.toContain("Modo de prueba");
  });

  it("links each row to its conversation with title, entity, phase and closing", () => {
    const open = listing({
      code: "1234-5-LE26",
      phase: "reviewing",
      closing: "2026-12-21T19:00:00.000Z",
    });
    const sent = listing({
      title: "Retiro de residuos",
      entity: "",
      phase: "sent",
      closed: true,
    });
    const markup = html("Bob", [open, sent]);
    expect(markup).toContain(`href="/chat?id=${open.conversationId}"`);
    expect(markup).toContain(`href="/chat?id=${sent.conversationId}"`);
    expect(markup).toContain("Municipalidad de Ejemplo · 1234-5-LE26");
    expect(markup).toContain("En revisión final");
    expect(markup).toContain("21 dic 2026 · 16:00");
    expect(markup).toContain("Enviada");
    expect(markup.match(/<h2[^>]*>(En curso|Anteriores)<\/h2>/g)).toHaveLength(
      2,
    );
  });

  it("keeps project actions inside the menu for both empty and populated lists", () => {
    for (const listings of [[], [listing()]]) {
      for (const agent of ["KAI", "Bob"] as const) {
        const home = html(agent, listings);
        expect(home).not.toContain('href="/chat?new=');
        expect(home).not.toContain('href="/tenders"');
        expect(home).not.toContain('aria-label="Hablar con');
      }
    }
  });

  it("shows an account with nothing yet an empty Mis licitaciones", () => {
    const kai = html("KAI", []);
    expect(kai).toContain("<h1>Mis licitaciones</h1>");
    expect(kai).toContain("Aún no tienes licitaciones");
    expect(kai).toContain('aria-label="Cuenta"');
    expect(kai).not.toContain("<h2");
    expect(html("Bob", [])).toContain("Aún no tienes ofertas");
    expect(html("KAI", [listing()])).not.toContain("Aún no tienes");
  });

  it("puts Cuenta at the start of the header, before the agent", () => {
    const kai = html("KAI", []);
    expect(kai).toContain('title="Mostrar menú de cuenta"');
    expect(kai.indexOf('aria-label="Cuenta"')).toBeLessThan(
      kai.indexOf('alt="KAI"'),
    );
  });

  it("lists to the supplier the tenders open to an Oferta, each with Preparar oferta", () => {
    const open = tender();
    const markup = html("Bob", [listing()], [open]);
    const region = markup.slice(markup.indexOf("Disponibles para postular"));
    expect(markup.indexOf("Disponibles para postular")).toBeGreaterThan(
      markup.indexOf("En curso"),
    );
    expect(region).toContain("Mantención de áreas verdes");
    expect(region).toContain("Municipalidad de Ejemplo");
    expect(region).toContain("21 dic 2026 · 16:00");
    expect(region).toContain("Preparar oferta");
  });

  it("tells the supplier when nothing is open to an Oferta", () => {
    const markup = html("Bob", [], []);
    expect(markup).toContain("Disponibles para postular");
    expect(markup).toContain("No hay licitaciones disponibles para postular.");
    expect(markup).not.toContain("Preparar oferta");
  });

  it("never offers the buyer a tender to choose, nor anyone to send", () => {
    for (const markup of [html("KAI", [listing()]), html("Bob", [listing()])])
      expect(markup).not.toContain("Enviar");
    const kai = html("KAI", [listing()]);
    expect(kai).not.toContain("Disponibles para postular");
    expect(kai).not.toContain("Preparar oferta");
  });
});
