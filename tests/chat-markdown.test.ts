import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Messages } from "../src/app/chat/thread";
import type { Message } from "../src/shared/contracts";
import { awarded, message, thread } from "./workspace-fixture";

const formatted = [
  "### Resumen de la Licitación",
  "",
  "El **Presupuesto disponible** es *referencial*.",
  "Monto: $234.892.700",
  "Plazo: 30 días",
  "",
  "- Revisar Bases técnicas",
  "- Completar Anexos",
  "",
  "| Partida | Unidad | Cantidad |",
  "| --- | --- | --- |",
  "| Limpieza de quebradas | m2 | 1.200 |",
].join("\n");

const said = (role: Message["role"], text: string): Message => ({
  ...message(role, role, 1, role === "assistant" ? [awarded] : []),
  text,
});

const html = (
  messages: Message[],
  live: { pending?: string; activity?: string; reply?: string } = {},
) =>
  renderToStaticMarkup(
    createElement(Messages, {
      agent: "KAI",
      thread: thread({ messages, files: [] }),
      pending: live.pending ? { kind: "sending", text: live.pending } : null,
      activity: live.activity ?? "",
      reply: live.reply ?? "",
    }),
  );

const expectFormatted = (markup: string) => {
  expect(markup).toContain("<h3>Resumen de la Licitación</h3>");
  expect(markup).toContain("<strong>Presupuesto disponible</strong>");
  expect(markup).toContain("<em>referencial</em>");
  expect(markup).toMatch(/Monto: \$234\.892\.700<br\/>\s*Plazo: 30 días/);
  expect(markup).toMatch(
    /<ul>\s*<li>Revisar Bases técnicas<\/li>\s*<li>Completar Anexos<\/li>\s*<\/ul>/,
  );
  expect(markup).toMatch(/<div[^>]*tabindex="0"[^>]*><table>/);
  expect(markup).toContain("<th>Partida</th>");
  expect(markup).toContain("<td>Limpieza de quebradas</td>");
  expect(markup).not.toContain("###");
  expect(markup).not.toContain("| Partida |");
};

describe("a reply from KAI or Bob", () => {
  it("shows headings, emphasis, line breaks, lists and tables", () => {
    expectFormatted(html([said("assistant", formatted)]));
  });

  it("shows the same formatting while the reply streams in", () => {
    const markup = html([], {
      pending: "¿Qué dice la Licitación?",
      activity: "readTender",
      reply: formatted,
    });
    expectFormatted(markup);
    expect(markup).toMatch(/role="status"[^]*Leyendo la Licitación/);
  });

  it("keeps the button that opens each Cita", () => {
    expect(html([said("assistant", formatted)])).toMatch(
      /<button[^>]*>Anterior\.pdf · pág\. 2<\/button>/,
    );
  });

  it("shows HTML and images as text and drops unsafe links", () => {
    const markup = html([
      said(
        "assistant",
        [
          '<img src="https://example.com/pixel.png" onerror="alert(1)">',
          "",
          "![Plano](https://example.com/plano.png)",
          "",
          "[Abrir](javascript:alert(1)) y [Mercado Público](https://www.mercadopublico.cl)",
        ].join("\n"),
      ),
    ]);
    expect(markup).toContain("&lt;img src=");
    expect(markup).not.toMatch(/<img[^>]*example\.com/);
    expect(markup).toContain("<p>Plano</p>");
    expect(markup).not.toContain("javascript:");
    expect(markup).toContain('href="https://www.mercadopublico.cl"');
  });
});

describe("what the person writes", () => {
  it("stays literal, sent or pending", () => {
    const text = "### Pregunta\n**¿Cuánto cuesta?**\n| a | b |";
    const markup = html([said("user", text)], {
      pending: text,
      activity: "Pensando",
    });
    expect(markup).not.toContain("<h3>");
    expect(markup).not.toContain("<strong>");
    expect(
      markup.split("### Pregunta\n**¿Cuánto cuesta?**\n| a | b |"),
    ).toHaveLength(3);
  });
});
