// Checks for the opt-in live cases (tests/live-cases.mjs): whether a database is
// safe to seed, and whether each Viabilidad citation quotes the Licitación and
// the Ficha de empresa exactly at the path it names.
import { clp, companyFact, type CompanyProfile } from "../src/offers/company";
import { viabilityParts } from "../src/offers/viability";

type Fact = { path: string; quote: string };
type Citation = { tender: Fact; company: Fact | null };

const loopback = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

// The live cases may write to the database only when it and the app run on the
// same loopback host, so a run can never seed a shared or production database.
export function isolatedDatabase(
  databaseUrl: string | undefined,
  origin: string,
) {
  if (!databaseUrl) return "DATABASE_URL is not set";

  const database = new URL(databaseUrl).hostname;
  const app = new URL(origin).hostname;

  if (!loopback.has(database))
    return "database host " + database + " is not local";

  if (!loopback.has(app)) return "app host " + app + " is not local";

  return null;
}

// What the published Licitación holds at a path, quoted as the Viabilidad does.
function tenderQuote(tender: unknown, path: string) {
  let value: unknown = tender;

  for (const key of path.split(".")) {
    if (Array.isArray(value)) {
      const item: unknown = value.find(
        (entry: { id?: unknown }) => entry?.id === key,
      );
      value =
        item && typeof item === "object" && "description" in item
          ? item.description
          : item;
    } else if (value && typeof value === "object")
      value = (value as Record<string, unknown>)[key];
    else return undefined;
  }

  if (typeof value === "string") return value;

  if (typeof value === "number") return clp(value);

  if (value && typeof value === "object" && "pending" in value) {
    const { reason } = value.pending as { reason: string };
    return "Pendiente: " + reason;
  }

  return undefined;
}

export function citationIssues(
  data: Record<string, unknown>,
  tender: unknown,
  company: CompanyProfile,
) {
  return Object.values(viabilityParts).flatMap((part) => {
    const area = data[part] as { citations?: Citation[] } | undefined;

    if (!area?.citations?.length) return [part + ": missing"];

    return area.citations.flatMap(({ tender: cited, company: fact }, index) => {
      const at = part + "." + index + ": ";
      const issues: string[] = [];

      if (tenderQuote(tender, cited.path) !== cited.quote)
        issues.push(
          at + "tender " + cited.path + " quotes «" + cited.quote + "»",
        );

      if (fact && companyFact(company, fact.path)?.quote !== fact.quote)
        issues.push(at + "Ficha " + fact.path + " quotes «" + fact.quote + "»");

      return issues;
    });
  });
}
