import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  folders,
  planRows,
  progress,
  statusLabels,
} from "../src/app/chat/tree-view";
import { Tree } from "../src/app/chat/tree";
import type { Stage, WorkspaceDocument } from "../src/workspace/model";
import { workspaceOf } from "../src/workspace/workspace";
import { bob, kai } from "./workspace-fixture";

const stage = (id: string, status: Stage["status"]): Stage => ({
  id,
  name: id,
  short: id,
  status,
  steps: [],
});
const doc = (id: string, folder: string): WorkspaceDocument => ({
  id,
  title: id,
  folder,
  icon: "text",
  meta: "",
  stage: null,
  source: true,
  view: { kind: "reader", sections: [] },
});

describe("the plan's rules", () => {
  it("counts the done stages over all of them, the opportunity included", () => {
    expect(
      progress([
        stage("opportunity", "done"),
        stage("bases", "done"),
        stage("antecedents", "review"),
        stage("technical", "current"),
        stage("final", "pending"),
      ]),
    ).toBe("2 de 5");
    expect(progress([])).toBe("0 de 0");
  });

  it("keeps the opportunity in plan order", () => {
    expect(
      planRows({
        agent: "KAI",
        stages: [stage("opportunity", "done"), stage("bases", "current")],
      }).map(({ id }) => id),
    ).toEqual(["opportunity", "bases"]);
  });

  it("names each status without the glossary's Pendiente", () => {
    expect(statusLabels).toEqual({
      done: "Completada",
      current: "Paso actual",
      pending: "Por hacer",
      review: "Por revisar",
    });
  });

  it("groups the documents by folder in the order they come", () => {
    expect(
      folders([
        doc("a", "Antecedentes"),
        doc("b", "Documentos de licitación"),
        doc("c", "Antecedentes"),
      ]),
    ).toEqual([
      {
        name: "Antecedentes",
        documents: [doc("a", "Antecedentes"), doc("c", "Antecedentes")],
      },
      {
        name: "Documentos de licitación",
        documents: [doc("b", "Documentos de licitación")],
      },
    ]);
  });
});

describe("the tree", () => {
  const workspace = workspaceOf(kai());
  const html = (selected: string | null, disabled = false, plan = workspace) =>
    renderToStaticMarkup(
      createElement(Tree, {
        workspace: plan,
        selected,
        disabled,
        visit: () => {},
        openView: () => {},
      }),
    );
  const opening = (markup: string, name: string) =>
    markup.match(new RegExp(`<button[^>]*>(?:(?!</button>).)*${name}`))?.[0] ??
    "";

  it("shows the plan with its counter and one row per stage", () => {
    const markup = html(null);
    expect(markup).toContain("Plan de trabajo");
    expect(markup).not.toContain("Faltan las Bases administrativas");
    expect(markup).toContain(progress(workspace.stages));
    for (const row of planRows(workspace))
      expect(markup).toMatch(
        new RegExp(
          `${row.name}( · |<span class="sr-only"> · )${statusLabels[row.status]}`,
        ),
      );
  });

  it("names the plan and document lists for screen readers", () => {
    const markup = html("technical");
    for (const heading of ["Plan de trabajo", "Documentos de la licitación"]) {
      const id = markup.match(new RegExp(`<h2 id="([^"]+)">${heading}`))?.[1];
      expect(id).toBeDefined();
      expect(markup).toMatch(new RegExp(`<ul[^>]*aria-labelledby="${id}"`));
    }
  });

  for (const input of [kai(), bob()]) {
    it(`marks the current step without implying ${input.agent} is running`, () => {
      const plan = workspaceOf(input);
      const markup = html(null, false, {
        ...plan,
        stages: [{ ...stage("bases", "current"), name: "Revisar bases" }],
      });
      expect(markup).toContain("Paso actual");
      expect(markup).not.toContain("animate-spin");
      expect(markup.includes("Faltan las Bases administrativas")).toBe(
        input.agent === "KAI",
      );
    });
  }

  it("opens the stage in progress and each stage to review on its steps", () => {
    const stages = workspace.stages.map((stage) =>
      stage.id === "technical"
        ? { ...stage, status: "current" as const }
        : stage,
    );
    const markup = renderToStaticMarkup(
      createElement(Tree, {
        workspace: { ...workspace, stages },
        selected: null,
        disabled: false,
        visit: () => {},
        openView: () => {},
      }),
    );
    const technical = stages.find(({ id }) => id === "technical");
    expect(technical?.steps.length).toBeGreaterThan(0);
    expect(markup).toMatch(
      /aria-label="Bases técnicas · Paso actual"[^>]*aria-expanded="true"/,
    );
    expect(markup).toMatch(
      /aria-label="Revisar bases · Completada"[^>]*aria-expanded="false"/,
    );
    for (const step of technical?.steps ?? [])
      expect(markup).toContain(step.title);
    const review = html(null);
    expect(review).toMatch(
      /aria-label="Bases técnicas · Por revisar"[^>]*aria-expanded="true"/,
    );
  });

  it("shows a stage with no step and no reason as a plain row", () => {
    const markup = html(null);
    expect(markup).toContain("Revisión final");
    expect(markup).not.toMatch(
      /aria-label="Revisión final ·[^"]*"[^>]*aria-expanded/,
    );
    expect(markup).toMatch(
      /Revisión final<span class="sr-only"> · Paso actual<\/span>/,
    );
  });

  it("lists every document under its folder and marks the open one", () => {
    const markup = html("technical");
    expect(markup).toContain(
      `Documentos de la licitación<small>${workspace.documents.length}</small>`,
    );
    for (const { name } of folders(workspace.documents))
      expect(markup).toContain(name);
    expect(markup).toMatch(/aria-current="true"[^>]*>.*?Bases técnicas/);
  });

  it("disables every document but the open one while the workspace is locked", () => {
    const markup = html("ficha", true);
    const buttons = [
      ...markup.matchAll(/<button[^>]*data-document="([^"]+)"[^>]*>/g),
    ];
    expect(buttons.length).toBe(workspace.documents.length);
    for (const [tag, id] of buttons)
      expect(tag.includes(' disabled=""')).toBe(id !== "ficha");
  });

  it("opens the plan with the opportunity, pressed while its graph is open", () => {
    const opportunity = workspace.stages.find(({ id }) => id === "opportunity");
    const closed = html(null);
    const shown = html("knowledge");
    expect(opportunity).toBeDefined();
    expect(closed.indexOf("Analizar la oportunidad")).toBeLessThan(
      closed.indexOf("Revisar bases"),
    );
    expect(closed).toContain(
      `Analizar la oportunidad<span class="sr-only"> · ${statusLabels[opportunity?.status ?? "done"]}</span>`,
    );
    expect(opening(closed, "Analizar la oportunidad")).toContain(
      'aria-pressed="false"',
    );
    expect(opening(shown, "Analizar la oportunidad")).toContain(
      'aria-pressed="true"',
    );
  });

  it("ends the plan with the Actividad and its count of entries", () => {
    const markup = html("history");
    expect(markup).toContain(
      `Actividad</span><small>${workspace.entries.length}</small>`,
    );
    expect(opening(markup, "Actividad")).toContain('aria-pressed="true"');
    expect(markup.indexOf("Actividad")).toBeLessThan(
      markup.indexOf("Documentos de la licitación<small>"),
    );
  });

  it("keeps the two views closed to a locked workspace unless one is open", () => {
    const locked = html("ficha", true);
    expect(opening(locked, "Analizar la oportunidad")).toContain(
      ' disabled=""',
    );
    expect(opening(locked, "Actividad")).toContain(' disabled=""');
    expect(opening(html("history", true), "Actividad")).not.toContain(
      ' disabled=""',
    );
  });
});
