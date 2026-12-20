import { describe, expect, it } from "vitest";
import {
  countLabel,
  filterEntries,
  placeLabel,
  stageLine,
  timeLabel,
} from "../src/app/chat/history-rules";
import type { Entry, Stage, WorkspaceDocument } from "../src/workspace/model";

const zone = "America/Santiago";
const entry = (id: string, stage: string | null): Entry => ({
  id,
  at: null,
  who: "KAI",
  stage,
  action: "Guardó una Versión",
  detail: "",
  passages: [],
  places: [],
});
const stage: Stage = {
  id: "technical",
  name: "Bases técnicas",
  short: "Técnicas",
  status: "current",
  steps: [],
};
const bases: WorkspaceDocument = {
  id: "bases",
  title: "Bases técnicas",
  folder: "Licitación",
  icon: "draft",
  meta: "",
  stage: null,
  source: false,
  view: {
    kind: "reader",
    sections: [
      { id: "training", title: "Capacitación", body: "", passages: [] },
    ],
  },
};

describe("filterEntries", () => {
  const entries = [entry("a", "technical"), entry("b", null), entry("c", "x")];

  it("keeps every entry under Todos", () => {
    expect(filterEntries(entries, null)).toEqual(entries);
  });

  it("keeps only the entries of the chosen stage", () => {
    expect(filterEntries(entries, "technical").map(({ id }) => id)).toEqual([
      "a",
    ]);
  });
});

describe("countLabel", () => {
  it("names one registro in singular", () => {
    expect(countLabel(1)).toBe("1 registro");
  });

  it("names zero and many in plural with Chilean grouping", () => {
    expect(countLabel(0)).toBe("0 registros");
    expect(countLabel(1234)).toBe("1.234 registros");
  });
});

describe("timeLabel", () => {
  const now = new Date("2026-12-19T15:00:00Z");

  it("shows the hour for a fact of today in the given zone", () => {
    expect(timeLabel("2026-12-19T12:04:00Z", now, zone)).toBe("09:04");
  });

  it("shows the day when the zone has already left that date", () => {
    // 02:30 UTC is 23:30 of the day before in Santiago.
    expect(timeLabel("2026-12-19T02:30:00Z", now, zone)).toBe("18 dic");
  });

  it("adds the year for a fact of another year", () => {
    expect(timeLabel("2025-05-13T15:00:00Z", now, zone)).toBe("13 may 2025");
  });
});

describe("stageLine", () => {
  it("joins the stage name and the version", () => {
    expect(stageLine({ ...entry("a", "technical"), version: 2 }, [stage])).toBe(
      "Bases técnicas · v2",
    );
  });

  it("shows the version alone for an entry of the whole project", () => {
    expect(stageLine({ ...entry("a", null), version: 3 }, [stage])).toBe("v3");
  });

  it("shows nothing without a known stage or a version", () => {
    expect(stageLine(entry("a", "unknown"), [stage])).toBeNull();
  });
});

describe("placeLabel", () => {
  it("names the document and the section", () => {
    expect(
      placeLabel({ document: "bases", section: "training" }, [bases]),
    ).toBe("Bases técnicas · Capacitación");
  });

  it("names the cited page of an uploaded PDF", () => {
    const pdf: WorkspaceDocument = {
      ...bases,
      id: "attachment:a-1",
      title: "Anterior.pdf",
      view: {
        kind: "original",
        original: null,
        pages: [
          {
            number: 2,
            section: {
              id: "page-2",
              title: "Página 2",
              body: "",
              passages: [],
            },
          },
        ],
      },
    };

    expect(
      placeLabel({ document: "attachment:a-1", section: "page-2" }, [pdf]),
    ).toBe("Anterior.pdf · Página 2");
  });

  it("names the document alone when the section is not in its view", () => {
    expect(placeLabel({ document: "bases", section: "gone" }, [bases])).toBe(
      "Bases técnicas",
    );
  });

  it("falls back to a generic name for an unknown document", () => {
    expect(placeLabel({ document: "missing" }, [bases])).toBe("Documento");
  });
});
