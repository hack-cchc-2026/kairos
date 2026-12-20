import { describe, expect, it } from "vitest";
import { costingOf } from "../src/tenders/costing";
import { demoTender } from "../src/tenders/demo";
import { planProcess, planRequest } from "../src/tenders/plan-process";
import { checkPublish, Rejected } from "../src/tenders/rules";
import type { TenderDocument, TenderWrite } from "../src/tenders/schema";

// OT 04 / K10: the person asks KAI to set the Tramo and the Cronograma once the
// Partidas are costed. Code classifies and schedules; nothing is preloaded.
const publication = "2026-12-21T12:00:00-03:00";

function repository(data: TenderDocument) {
  const saved: TenderWrite[][] = [];
  const draft = { id: "t", status: "draft" as const, need: null, data };

  return {
    saved,
    draft,
    load: async () => draft,
    save: async (_chat: unknown, _basis: unknown, writes: TenderWrite[]) => {
      saved.push(writes);
      draft.data = writes.reduce(
        (data, write) => ({ ...data, [write.part]: write.value }),
        draft.data,
      );
    },
  };
}

const chat = { id: "c", ownerId: "u" };

function publishIssues(data: TenderDocument) {
  try {
    checkPublish({ status: "draft", data }, "kai", new Date(publication));
  } catch (error) {
    if (error instanceof Rejected) return error.issues.map((i) => i.path);
    throw error;
  }
  return [];
}
const signal = AbortSignal.timeout(5000);

// One Partida of $1.000.000, an L1 the amount alone does not make analysed.
const item = { id: "p1", description: "Única", unit: "gl", quantity: 1 };
const small: TenderDocument = {
  ...demoTender,
  procedure: undefined,
  schedule: undefined,
  items: [item],
  costing: costingOf([item], {
    p1: {
      supplies: [
        {
          kind: "labor",
          description: "Servicio",
          unit: "gl",
          yield: 1,
          price: {
            amount: 1000000,
            source: { kind: "user", correctedOn: "2026-12-19" },
          },
        },
      ],
      overheadPct: 0,
      profitPct: 0,
    },
  }),
};

// The demo Partidas with their APUs, without a stored tier or schedule.
const costed: TenderDocument = {
  ...demoTender,
  costing: costingOf(demoTender.items ?? [], demoTender.costing?.apu ?? {}),
  procedure: undefined,
  schedule: undefined,
};

describe("planning the process from the costed Partidas", () => {
  it("writes the Tramo at December's UTM and a Cronograma that respects its minimum term", async () => {
    const store = repository(costed);
    const result = await planProcess(
      store,
      chat,
      { publication, greatComplexity: false },
      signal,
    );

    expect(store.saved.map((writes) => writes.map((w) => w.part))).toEqual([
      ["procedure", "schedule"],
    ]);
    expect(result.procedure.type).toBe("LR");
    expect(result.schedule.publication).toBe(publication);
    expect(result.schedule.closing).toBe("2027-01-21T15:00:00-03:00");
    // The stored Tramo and Cronograma no longer hold publication.
    expect(
      publishIssues(store.draft.data).filter((path) =>
        /^(procedure|schedule\.closing)/.test(path),
      ),
    ).toEqual([]);
  });

  it("follows a changed Presupuesto referencial instead of keeping the old Tramo", async () => {
    const store = repository(costed);
    await planProcess(
      store,
      chat,
      { publication, greatComplexity: false },
      signal,
    );
    store.draft.data = small;
    expect(publishIssues(store.draft.data)).toContain("procedure");

    const after = await planProcess(
      store,
      chat,
      { publication, greatComplexity: false },
      signal,
    );

    expect(after.procedure.type).toBe("L1");
    expect(publishIssues(store.draft.data)).not.toContain("procedure");
  });

  it("refuses to plan while the Presupuesto referencial is pending, writing nothing", async () => {
    const store = repository({ ...costed, costing: undefined });

    await expect(
      planProcess(store, chat, { publication, greatComplexity: false }, signal),
    ).rejects.toThrow(/Primero calcula el Presupuesto referencial/);
    expect(store.saved).toEqual([]);
  });

  it("leaves the analysis pending for legal while the complexity is unknown", async () => {
    const store = repository(small);
    const result = await planProcess(
      store,
      chat,
      { publication, greatComplexity: "unknown" },
      signal,
    );

    expect(result.procedure.mandatoryAnalysis).toMatchObject({
      pending: { role: "legal" },
    });
  });
});

describe("the award date the person states", () => {
  it("records it after the opening, so only the person's dates hold publication", async () => {
    const store = repository(costed);
    const result = await planProcess(
      store,
      chat,
      {
        publication,
        greatComplexity: false,
        award: "2027-03-15T15:00:00-03:00",
      },
      signal,
    );

    expect(result.schedule.award).toBe("2027-03-15T15:00:00-03:00");
    expect(
      publishIssues(store.draft.data).filter((path) =>
        path.startsWith("schedule"),
      ),
    ).toEqual([]);
  });

  it("refuses an award before the opening, writing nothing", async () => {
    const store = repository(costed);

    await expect(
      planProcess(
        store,
        chat,
        {
          publication,
          greatComplexity: false,
          award: "2027-01-05T15:00:00-03:00",
        },
        signal,
      ),
    ).rejects.toThrow(/después de la apertura/);
    expect(store.saved).toEqual([]);
  });
});

describe("reading the planning request from the chat", () => {
  it("takes the planned publication day and the complexity the person states", () => {
    expect(
      planRequest(
        "Calcula el tramo y el cronograma para publicar el 21-12-2026, sin gran complejidad.",
      ),
    ).toEqual({ publication, greatComplexity: false, award: null });
    expect(
      planRequest(
        "Calcula el tramo y el cronograma para publicar el 21-12-2026 y adjudicar el 15-03-2027.",
      ),
    ).toEqual({
      publication,
      greatComplexity: "unknown",
      award: "2027-03-15T15:00:00-03:00",
    });
    expect(
      planRequest(
        "Recalcula el tramo y el cronograma para publicar el 2026-12-21.",
      ),
    ).toEqual({ publication, greatComplexity: "unknown", award: null });
  });

  it("ignores another request and a message without a valid day", () => {
    expect(planRequest("Revisa los precios")).toBeUndefined();
    expect(planRequest("Calcula el tramo y el cronograma")).toEqual({
      publication: null,
      greatComplexity: "unknown",
      award: null,
    });
    expect(
      planRequest(
        "Calcula el tramo y el cronograma para publicar el 31-02-2026",
      ),
    ).toEqual({ publication: null, greatComplexity: "unknown", award: null });
  });
});
