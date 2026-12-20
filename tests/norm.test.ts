import { describe, expect, it } from "vitest";
import { repealedDecree, repealedRegulation } from "../src/tenders/norm";

const patterns = [
  ["the drafting's repealedRegulation", repealedRegulation],
  ["the review's repealedDecree", repealedDecree.cited],
] as const;

describe("the substitute norm table", () => {
  it.each(patterns)(
    "%s recognizes citations of the repealed regulation",
    (_, pattern) => {
      const cites = (text: string) => text.match(pattern) !== null;
      const cited = [
        "según el Decreto 250 de 2004",
        "conforme al D.S. N° 250 de Hacienda",
        "conforme al D.S. N.º 250 de Hacienda",
        "el Decreto N.° 250",
        "el decreto supremo Nº 250",
        "DS 250",
        "el Decreto Nro. 250",
      ];

      expect(cited.filter(cites)).toEqual(cited);
    },
  );

  it.each(patterns)(
    "%s ignores other numbers that contain 250",
    (_, pattern) => {
      const cites = (text: string) => text.match(pattern) !== null;
      const other = [
        "Decreto 2501 de 2010",
        "250 metros de cauce",
        "decreto 1250",
      ];

      expect(other.filter(cites)).toEqual([]);
    },
  );
});
