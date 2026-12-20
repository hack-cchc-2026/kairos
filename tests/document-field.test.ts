import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { DocumentField } from "../src/app/chat/document-field";

const words = "Primer párrafo.\nSegundo párrafo.";
const render = (props: Partial<Parameters<typeof DocumentField>[0]> = {}) =>
  renderToStaticMarkup(
    createElement(DocumentField, {
      id: "plan",
      label: "Plan de seguridad",
      defaultValue: words,
      ...props,
    }),
  );

it("shows the text with its paragraph breaks and opens Univer Docs only on demand", () => {
  const markup = render({ name: "seguridad" });

  expect(markup).toContain(">" + words + "</p>");
  expect(markup).toContain('class="whitespace-pre-wrap');
  expect(markup).toMatch(
    /<button[^>]*id="plan"[^>]*aria-label="Editar Plan de seguridad"[^>]*>Editar<\/button>/,
  );
  expect(markup).toContain(
    '<input type="hidden" name="seguridad" value="' + words + '"/>',
  );
  expect(markup).not.toContain("<textarea");
  expect(markup).not.toContain("Editor de");
});

it("keeps a read-only field out of edition and out of the form", () => {
  const markup = render({ name: "seguridad", disabled: true });

  expect(markup).toContain(">" + words + "</p>");
  expect(markup).not.toContain("<button");
  expect(markup).toContain(
    '<input type="hidden" disabled="" name="seguridad" value="' + words + '"/>',
  );
});

it("names an empty field and flags it when the form requires text", () => {
  const optional = render({ defaultValue: "" });
  expect(optional).toContain("Sin texto");
  expect(optional).not.toContain("Escribe el texto antes de guardar.");

  const markup = render({ defaultValue: "", required: true });
  const missing =
    /<p id="([^"]+)"[^>]*>Escribe el texto antes de guardar\./.exec(markup);
  expect(missing).not.toBeNull();
  expect(markup).toMatch(
    new RegExp('aria-describedby="[^"]*' + missing?.[1] + '"[^>]*>Editar<'),
  );
});
