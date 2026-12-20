import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { Tree } from "../src/app/chat/tree";
import { sendIssues } from "../src/offers/rules";
import { workspaceOf } from "../src/workspace/workspace";
import { bob, offer, sendable, tender } from "./workspace-fixture";
import type { OfferDocument } from "../src/offers/schema";

const report = { revision: 4, findings: [] };
function plan(data: OfferDocument, contentRevision = 4) {
  const issues = sendIssues(data, tender, { revision: 6, contentRevision });
  return workspaceOf(bob({ offer: offer(data, { issues }) })).stages;
}
it("keeps working on independent parts without advancing past unconfirmed prices", () => {
  const data = sendable();
  const pending = {
    pending: { role: "bidder" as const, reason: "Confirma el precio." },
  };
  const economic = { ...data.economic, p1: { unitPrice: pending } };
  const partial = plan({ ...data, technical: undefined, economic });
  expect(partial.find((row) => row.status === "current")?.id).toBe("technical");
  const waiting = plan({ ...data, economic });
  expect(waiting.find((row) => row.id === "economic")?.status).toBe("review");
  expect(waiting.slice(-3).map((row) => row.status)).toEqual([
    "pending",
    "pending",
    "pending",
  ]);
});
it("tracks each report independently and reopens both after an edit", () => {
  const prepared = sendable();
  const one = { ...prepared, buyerReview: report };
  expect(
    plan(prepared)
      .slice(-3)
      .map((row) => row.status),
  ).toEqual(["current", "pending", "pending"]);
  expect(
    plan(one)
      .slice(-3)
      .map((row) => row.status),
  ).toEqual(["done", "current", "pending"]);
  const both = { ...one, bidderReview: report };
  expect(
    plan(both)
      .slice(-3)
      .map((row) => row.status),
  ).toEqual(["done", "done", "review"]);
  const stale = plan(both, 5);
  expect(stale.slice(-3).map((row) => row.status)).toEqual([
    "current",
    "pending",
    "pending",
  ]);
  expect(stale.at(-3)?.reason).toMatch(/vencida/i);
});
it("reserves admissibility for the supplier without reopening a current report", () => {
  const finding = {
    id: "f1",
    severity: "admissibility" as const,
    description: "Falta la firma.",
    evidence: [{ path: "a", quote: "b" }],
  };
  const rows = plan({
    ...sendable(),
    buyerReview: { ...report, findings: [finding] },
    bidderReview: report,
  });
  expect(rows.slice(-3).map((row) => row.status)).toEqual([
    "done",
    "done",
    "review",
  ]);
  expect(rows.at(-1)?.reason).toContain("1 hallazgo de admisibilidad");
});
it("uses the conversation's live progress in Bob's tree", () => {
  const render = (working: boolean) =>
    renderToStaticMarkup(
      createElement(Tree, {
        activity: "technical-analyst · writeApuStructure",
        working,
        workspace: workspaceOf(bob()),
        selected: null,
        disabled: false,
        visit: () => {},
        openView: () => {},
      }),
    );
  expect(render(true)).toContain("Armando la Cubicación");
  expect(render(true)).not.toContain("technical-analyst");
  expect(render(false)).not.toContain("Armando la Cubicación");
});

it("uses the supplier's field name for a saved missing company fact", () => {
  const rows = plan({
    ...sendable(),
    annexes: {
      "anexo-1": {
        rut: {
          pending: {
            role: "bidder",
            reason: "La Ficha de empresa no tiene identity.rut.",
          },
        },
      },
    },
  });
  const annexes = rows.find((row) => row.id === "annexes");
  expect(annexes?.reason).toContain("Falta el RUT en la Ficha de empresa.");
});

it("keeps published annex numbers and their targets in the plan and the reader", () => {
  const saved = offer();
  const titles = [
    "ANEXO N°1 Identificación",
    "ANEXO Nº1-A Unión temporal",
    "Declaraciones",
  ];
  const annexes = saved.tender.annexes.map((annex, i) => ({
    ...annex,
    title: titles[i],
  }));
  const workspace = workspaceOf(
    bob({
      offer: { ...saved, tender: { ...saved.tender, annexes } },
    }),
  );
  const steps = workspace.stages.find((row) => row.id === "annexes")?.steps;
  const labels = [titles[0], titles[1], "Anexo 3 · Declaraciones"];
  expect(steps?.map((step) => step.title)).toEqual(labels);
  expect(steps?.[1].place.section).toBe("annexes." + annexes[1].id);
  const reader = workspace.documents.find(
    (doc) => doc.id === "tender-annexes",
  )?.view;
  expect(
    reader?.kind === "reader" &&
      reader.sections.map((section) => section.title),
  ).toEqual(labels);
});
