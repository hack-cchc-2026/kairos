import { fillAnnexes } from "../src/offers/fill";
import { demoCompany } from "../src/offers/demo-company";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { AnnexesForm } from "../src/app/chat/offer-forms";
import { annexesFrom } from "../src/app/chat/offer-values";
import { annexesView } from "../src/offers/view";
import { submitIssues } from "../src/offers/rules";
import { missingSections } from "../src/tenders/prepare-bases";
import { demoTender } from "../src/tenders/demo";
import { offer } from "./workspace-fixture";

const { items, requirement } = demoTender;
const annexes = missingSections({ items, requirement })?.find(
  (w) => w.part === "annexes",
)?.value;
if (!annexes) throw new Error("Expected generated annexes");
const draft = offer();
const tender = { ...draft.tender, annexes };
const services = "servicios-similares";
const row = {
  mandante: "Cliente",
  servicio: "Limpieza",
  termino: "2025-05-01",
};
const current = { "anexo-2": { [services]: [row] } };
const name = "anexo-2.servicios-similares.0.inicio";
const view = annexesView(tender, current);

it("lets the supplier correct an experience date and add equipment without losing other cells", () => {
  const values = new Map([
    [name, "2025-01-01"],
    ["anexo-3.maquinaria.0.equipo", "Tolva"],
    ["anexo-3.maquinaria.0.cantidad", "2"],
    ["anexo-3.maquinaria.0.propia", "false"],
  ]);
  const saved = annexesFrom(view, current, (key) => values.get(key) ?? "");
  expect(saved["anexo-2"][services]).toEqual([
    { ...row, inicio: "2025-01-01" },
  ]);
  expect(saved["anexo-3"].maquinaria).toEqual([
    { equipo: "Tolva", cantidad: 2, propia: false },
  ]);
  expect(
    submitIssues({ annexes: saved }, tender).filter(
      (issue) =>
        issue.path.startsWith("annexes.anexo-2") ||
        issue.path.startsWith("annexes.anexo-3"),
    ),
  ).toEqual([]);
  expect(annexesFrom(view, current, () => "")).toEqual(current);
});
it("exposes a typed date input in drafts and locks the submitted row", () => {
  const render = (status: "draft" | "submitted") =>
    renderToStaticMarkup(
      createElement(AnnexesForm, {
        offer: { ...draft, tender, status, data: { annexes: current } },
        conversationId: "c1",
        saved: () => {},
        dirty: () => {},
      }),
    );
  const field = (html: string) =>
    html.match(/<input[^>]*>/g)?.find((tag) => tag.includes(name));
  expect(field(render("draft"))).toContain('type="date"');
  expect(field(render("submitted"))).toContain("disabled");
});

it("keeps a model mapping from copying the company RUT into the representative field", () => {
  const id = "rut-representante";
  const fill = {
    annexId: "anexo-1",
    fieldId: id,
    from: "ficha" as const,
    path: "identity.rut" as const,
  };
  const input = { tender, company: demoCompany, fills: [fill] };
  expect(
    fillAnnexes({ ...input, current: {} }).annexes["anexo-1"][id],
  ).toMatchObject({ pending: { role: "bidder" } });
  const corrected = { "anexo-1": { [id]: "11.111.111-1" } };
  expect(
    fillAnnexes({ ...input, current: corrected }).annexes["anexo-1"],
  ).toEqual(corrected["anexo-1"]);
});
