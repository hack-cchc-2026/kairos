import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { Tree } from "../src/app/chat/tree";
import { progress } from "../src/app/chat/tree-view";
import { workspaceOf } from "../src/workspace/workspace";
import { bob, ficha, kai, thread } from "./workspace-fixture";

const files = Array.from({ length: 10 }, (_, i) => ({
  name: i === 0 ? "Anexos.docx" : "Bases-" + i + ".pdf",
  processed: true,
  originalId: null,
  conversationId: "chat",
  messageId: "m1",
}));
const received = thread({
  needRegistered: true,
  files,
  tender: { status: "draft", data: {}, sources: {}, pages: {}, confirmed: [] },
});
const current = () => workspaceOf(kai({ thread: received, technical: null }));

it("records intake before reconstruction without inventing a running turn", () => {
  const plan = current();
  expect(plan.stages.slice(0, 4).map((s) => [s.name, s.status])).toEqual([
    ["Necesidad registrada", "done"],
    ["10 adjuntos recibidos", "done"],
    ["10 adjuntos procesados", "done"],
    ["Reconstruir licitación anterior", "current"],
  ]);
  expect(progress(plan.stages)).toBe("3 de 9");
  const html = renderToStaticMarkup(
    createElement(Tree, {
      workspace: plan,
      selected: null,
      disabled: false,
      visit: () => {},
      openView: () => {},
    }),
  );
  expect(html.indexOf("10 adjuntos procesados")).toBeLessThan(
    html.indexOf("Reconstruir licitación anterior"),
  );
  expect(html).toContain("Paso actual");
  expect(html).not.toContain("Reconstruyendo");
});
it("does not promote an archived original or an assistant claim to processed", () => {
  const partial = workspaceOf(
    kai({
      thread: {
        ...received,
        files: [
          ...files.slice(1),
          { ...files[0], processed: false, originalId: "saved" },
        ],
        status: "failed",
      },
    }),
  );
  expect(partial.stages[2]).toMatchObject({
    status: "review",
    name: "9 de 10 procesados",
  });
  expect(partial.stages[2].reason).toContain("1 adjunto");
  expect(partial.stages.filter((s) => s.status === "done")).toHaveLength(2);
});
it("does not require a Ficha for receipts or leak intake into Bob", () => {
  const input = thread({ files, tender: null, needRegistered: false });
  const plan = workspaceOf(kai({ thread: input }));
  expect(plan.stages[0]).toMatchObject({ id: "need", status: "current" });
  expect(plan.stages[2]).toMatchObject({ id: "processing", status: "done" });
  expect(plan.stages.filter((s) => s.status === "current")).toHaveLength(1);
  expect(workspaceOf(bob({ thread: input })).stages).toEqual(
    workspaceOf(bob()).stages,
  );
});
it("keeps publication separate from a pending budget and clears it on confirmation", () => {
  const review = ficha().amountReview;
  if (!review) throw Error("fixture");
  const stages = (confirmed: boolean) =>
    workspaceOf(
      kai({
        thread: {
          ...received,
          tender: ficha({
            amountReview: { ...review, amount: 15000, confirmed },
          }),
        },
      }),
    ).stages;
  expect(stages(false).find((s) => s.id === "opportunity")?.status).toBe(
    "done",
  );
  expect(stages(false).find((s) => s.id === "budget")?.status).toBe("review");
  expect(stages(true).find((s) => s.id === "budget")?.status).toBe("done");
  expect(stages(true).at(-1)?.status).not.toBe("done");
});

it("distinguishes historical evidence from the new budget and publication", () => {
  const stages = (remaining: number) =>
    workspaceOf(
      kai({
        thread: {
          ...received,
          historicalAmounts: { total: 3, remaining },
          tender: ficha(),
        },
      }),
    ).stages;
  expect(stages(2).find((s) => s.id === "historical-amounts")).toMatchObject({
    status: "review",
    reason: expect.stringContaining("2 montos"),
  });
  expect(stages(0).find((s) => s.id === "historical-amounts")).toMatchObject({
    status: "done",
  });
  const published = workspaceOf(
    kai({
      thread: {
        ...received,
        tender: ficha({ status: "published" }),
        historicalAmounts: { total: 3, remaining: 2 },
      },
    }),
  );
  expect(
    published.stages.some(
      (s) => s.status === "review" || s.status === "current",
    ),
  ).toBe(false);
});
it("uses the chat activity while working and never exposes tool names", () => {
  const render = (activity: string | null) =>
    renderToStaticMarkup(
      createElement(Tree, {
        activity,
        working: true,
        workspace: current(),
        selected: null,
        disabled: false,
        visit: () => {},
        openView: () => {},
      }),
    );
  expect(render("history-analyst · reconstructTender")).toContain(
    "Reconstruyendo la Licitación anterior",
  );
  expect(render("history-analyst · reconstructTender")).not.toContain(
    "reconstructTender",
  );
  expect(render(null)).not.toContain("Reconstruyendo");
});
it("keeps failed attachments under review even during another turn", () => {
  const saved = {
    ...received,
    status: "running",
    files: [{ ...files[0], processed: false, processing: false }],
  };
  const stages = workspaceOf(kai({ thread: saved })).stages;
  expect(stages[2].status).toBe("review");
  expect(stages[3].status).toBe("pending");
  expect(
    workspaceOf(
      kai({
        thread: { ...saved, files: [{ ...saved.files[0], processing: true }] },
      }),
    ).stages[2].status,
  ).toBe("current");
});
