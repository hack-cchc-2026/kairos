import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { FichaView } from "../src/app/chat/ficha";
import type { Ficha } from "../src/shared/contracts";
import { demoTender } from "../src/tenders/demo";

const ficha: Ficha = {
  status: "draft",
  confirmed: [],
  data: demoTender,
  pages: {},
  sources: {},
};
const label = (state: Ficha, phase?: "final-review") =>
  renderToStaticMarkup(createElement(FichaView, { ficha: state, phase })).match(
    /^<div[^>]*><p[^>]*>([^<]*)<\/p>/,
  )?.[1];

it("shows the three states of a Licitación: in preparation, in final review and published", () => {
  expect(label(ficha)).toBe("En preparación");
  expect(label({ ...ficha, technicalConversation: "t1" })).toBe(
    "En preparación",
  );
  expect(label(ficha, "final-review")).toBe("En revisión final");
  expect(label({ ...ficha, status: "published" })).toBe("Publicada");
  expect(label({ ...ficha, status: "published" }, "final-review")).toBe(
    "Publicada",
  );
});
