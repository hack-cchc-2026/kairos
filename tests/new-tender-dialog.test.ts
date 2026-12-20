import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Choices, Registered } from "../src/app/chat/new-tender-dialog";
import { chatMode } from "../src/app/chat/home-view";
import {
  openingMessage,
  referenceTenders,
} from "../src/tenders/reference-tenders";

const [tender] = referenceTenders;

describe("the choices behind «Nueva licitación»", () => {
  const html = renderToStaticMarkup(
    createElement(Choices, { existing: vi.fn() }),
  );

  it("offers a new tender, closed for this demo", () => {
    expect(html).toMatch(
      /<button[^>]*disabled=""[^>]*>(?:(?!<\/button>).)*Crear nueva licitación/s,
    );
    expect(html).toContain("No disponible en esta demo");
  });

  it("offers to start from an existing one", () => {
    expect(html).toMatch(
      /<button(?![^>]*disabled="")[^>]*>(?:(?!<\/button>).)*Crear a partir de existente/s,
    );
  });
});

describe("the registered tenders", () => {
  const choose = vi.fn();
  const render = (tenders: Parameters<typeof Registered>[0]["tenders"]) =>
    renderToStaticMarkup(createElement(Registered, { tenders, choose }));

  it("names each tender, its code and how many documents KAI will use", () => {
    const html = render([
      {
        ...tender,
        documents: [
          { name: "Bases.pdf", pages: 62 },
          { name: "EDA.pdf", pages: 5 },
        ],
      },
    ]);
    expect(html).toContain(tender.title);
    expect(html).toContain(tender.code + " · 2 documentos");
  });

  it("says when nothing is registered or still loading", () => {
    expect(render([])).toContain("Aún no hay licitaciones registradas");
    expect(render(null)).toContain("Buscando licitaciones registradas");
  });
});

describe("opening a conversation from a registered tender", () => {
  it("keeps the chosen tender in the address of a new conversation", () => {
    expect(chatMode({ new: "1", from: tender.code })).toEqual({
      kind: "new",
      key: "1",
      from: tender.code,
    });
  });

  it("ignores a tender the catalog does not list", () => {
    expect(chatMode({ new: "1", from: "9999-1-LE99" })).toEqual({
      kind: "new",
      key: "1",
      from: undefined,
    });
  });

  it("asks for the tender's editable documents and objective, then only what changes", () => {
    const text = openingMessage(tender);
    expect(text).toContain(tender.code);
    expect(text).toContain("limpieza de quebradas 2027");
    expect(text).toContain(
      "Usa sus documentos editables y su objetivo como base, y pregúntame solo qué quiero modificar.",
    );
  });
});
