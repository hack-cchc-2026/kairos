import type { Issue } from "../tenders/rules";
import type { OfferDocument } from "./schema";

const areas = [
  { name: "Legal", parts: ["legalViability", "annexes", "doubts"] },
  { name: "Financiera", parts: ["economicViability", "economic"] },
  { name: "Técnica", parts: ["technicalViability", "technical", "apu"] },
] as const;

export function preparation(data: OfferDocument, issues: Issue[]) {
  const blocked = new Set(issues.map((issue) => issue.path.split(".")[0]));
  return areas.map(({ name, parts }) => {
    const started = parts.some((part) => data[part] !== undefined);
    const ready = parts.every(
      (part) => data[part] !== undefined && !blocked.has(part),
    );
    return {
      name,
      ready,
      state: ready ? "Lista" : started ? "Con pendientes" : "Sin iniciar",
    };
  });
}

// Acknowledgments are child issues. Only the report itself can be stale.
export function currentReview(
  data: OfferDocument,
  issues: Issue[],
  part: "buyerReview" | "bidderReview",
) {
  return (
    data[part] !== undefined && !issues.some((issue) => issue.path === part)
  );
}
