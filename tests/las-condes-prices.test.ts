import { describe, expect, it } from "vitest";
import { previous } from "../src/tenders/demo-previous";
import { estimate } from "../src/tenders/estimate";
import { planProcess } from "../src/tenders/plan-process";
import type { TenderDocument, TenderWrite } from "../src/tenders/schema";
import { lasCondesPriceFiles } from "./las-condes-prices";

// OT 04: the synthetic price files cost the four Partidas the Las Condes PDFs
// rebuild, and the Presupuesto referencial they add up to sets the Tramo.
function draftOf(data: TenderDocument) {
  const draft = {
    id: "t",
    status: "draft" as const,
    need: { previousTender: previous.previousTender.code, changes: [] },
    data,
  };
  const write = (writes: TenderWrite[]) => {
    draft.data = writes.reduce(
      (data, w) => ({ ...data, [w.part]: w.value }),
      draft.data,
    );
  };
  return {
    draft,
    prices: {
      load: async () => draft,
      save: async (
        _chat: unknown,
        _basis: unknown,
        change: Extract<TenderWrite, { part: "costing" }>,
      ) => write([change]),
    },
    plan: {
      load: async () => draft,
      save: async (_chat: unknown, _basis: unknown, writes: TenderWrite[]) =>
        write(writes),
    },
  };
}

const chat = { id: "c", ownerId: "u" };
const signal = AbortSignal.timeout(5000);
const noWeb = async () => [];

describe("costing the Las Condes Partidas from the synthetic price files", () => {
  it("prices every Partida from the two offers and sets an LP Tramo", async () => {
    const { draft, prices, plan } = draftOf({ ...previous });

    const result = await estimate(
      prices,
      chat,
      { kind: "estimate", files: lasCondesPriceFiles(), lookup: noWeb },
      signal,
    );

    expect(Object.keys(result.costing.apu).sort()).toEqual(
      previous.items.map((item) => item.id).sort(),
    );
    expect(result.costing.referenceBudget).toBe(247400000);

    const { procedure, schedule } = await planProcess(
      plan,
      chat,
      { publication: "2026-12-21T12:00:00-03:00", greatComplexity: false },
      signal,
    );
    expect(procedure.type).toBe("LP");
    expect(schedule.closing).toBe("2027-01-11T15:00:00-03:00");
    expect(draft.data.items).toEqual(previous.items);
  });

  it("leaves the Presupuesto referencial pending without the offers", async () => {
    const { prices } = draftOf({ ...previous });

    const result = await estimate(
      prices,
      chat,
      {
        kind: "estimate",
        files: lasCondesPriceFiles().slice(0, 1),
        lookup: noWeb,
      },
      signal,
    );

    expect(result.costing.referenceBudget).toMatchObject({
      pending: { role: "procurement" },
    });
  });
});
