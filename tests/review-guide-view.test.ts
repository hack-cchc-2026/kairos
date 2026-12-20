import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { BasesGuide } from "../src/app/chat/review/bases-guide";
import { RubricCalibration } from "../src/app/chat/review/rubric-calibration";
import type { AmountReview } from "../src/shared/contracts";
import { demoTender } from "../src/tenders/demo";
import { pendingFor } from "../src/tenders/schema";

const [guarantee, fines] = demoTender.bases.administrative;
const review: AmountReview = {
  conversationId: "c1",
  revision: 4,
  proposals: [],
  guaranteeWarnings: [],
  version: "v1",
  amount: null,
  confirmed: false,
  blockers: [],
  bases: {
    technical: demoTender.bases.technical,
    administrative: [
      guarantee,
      { ...fines, text: pendingFor("legal", "Definir las multas.") },
      { ...fines, id: "a9", text: pendingFor("legal", "Definir las multas.") },
    ],
  },
  annexes: [],
};

it("K12 shows the 12 numerales of the draft and asks the simulated contact once per omission", () => {
  const html = renderToStaticMarkup(BasesGuide({ review }));

  expect(html.match(/<li>/g)?.length).toBe(12 + 1);
  expect(html).toContain("12. Incumplimientos y sanciones · Consulta abierta");
  expect(html).toContain("7. Garantías exigidas · Con cláusula");
  expect(html).toContain("A.14 · pp. 31–33");
  expect(html.match(/<li>Multas<\/li>/g)).toHaveLength(1);
  expect(html).toContain("No se envían mensajes reales");
});

it("K12 shows no guide without Bases", () => {
  expect(BasesGuide({ review: { ...review, bases: undefined } })).toBeNull();
});

it("K13 renders the calibration with the example's scores and states it grades no real offer", () => {
  const html = renderToStaticMarkup(createElement(RubricCalibration));

  expect(html).toContain("42 meses únicos · nota 70");
  expect(html).toContain("Metodología 77,5 · Nota final 80,625");
  expect(html).toContain("No califica ofertas reales ni adjudica");
});
