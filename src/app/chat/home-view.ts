import { z } from "zod";
import { referenceCode, type ReferenceCode } from "@/tenders/reference-tenders";
import type { TenderSummary } from "@/server/offer-thread";
import type { Listing, Phase } from "@/workspace/model";
import type { Agent } from "./sides";

// What /chat opens: the home, a new conversation or one the address names.
export type ChatMode =
  | { kind: "home" }
  | { kind: "new"; key: string; from?: ReferenceCode }
  | { kind: "detail"; id: string };

// The query of /chat as Next.js hands it over.
export type Address = {
  id?: string | string[];
  new?: string | string[];
  from?: string | string[];
};

// An empty or repeated parameter counts as missing.
const param = z.string().min(1).optional().catch(undefined);
const address = z.object({
  id: param,
  new: param,
  from: referenceCode.optional().catch(undefined),
});

export function chatMode(params: Address): ChatMode {
  const { id, new: key, from } = address.parse(params);
  if (id) return { kind: "detail", id };
  if (key) return { kind: "new", key, from };
  return { kind: "home" };
}

export const phaseLabels: Record<Phase, string> = {
  preparing: "En preparación",
  reviewing: "En revisión final",
  published: "Publicada",
  sent: "Enviada",
};

export const emptyLists: Record<Agent, { empty: string; hint: string }> = {
  KAI: {
    empty: "Aún no tienes licitaciones",
    hint: "Abre el menú lateral y elige «Nueva licitación» para empezar con KAI.",
  },
  Bob: {
    empty: "Aún no tienes ofertas",
    hint: "Elige una licitación disponible o abre «Licitaciones» en el menú lateral para explorar el catálogo.",
  },
};

// The published Licitaciones the supplier has no Oferta for yet.
export const unanswered = (tenders: TenderSummary[]) =>
  tenders.filter(({ offer }) => offer === null);

export type HomeSection = { title: string; listings: Listing[] };

// Open work first, then what is published or sent. An empty section is left out.
export function homeSections(listings: Listing[]): HomeSection[] {
  const sections = [
    { title: "En curso", listings: listings.filter(({ closed }) => !closed) },
    { title: "Anteriores", listings: listings.filter(({ closed }) => closed) },
  ];
  return sections.filter((section) => section.listings.length > 0);
}

// Closings are Chilean: the time reads the same wherever the server runs.
const parts = new Intl.DateTimeFormat("es-CL", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "America/Santiago",
});

export function closingLabel(closing: string | null) {
  if (closing === null) return null;
  const part = new Map(
    parts
      .formatToParts(new Date(closing))
      .map(({ type, value }) => [type, value]),
  );
  const month = (part.get("month") ?? "").replace(".", "");
  return `${part.get("day")} ${month} ${part.get("year")} · ${part.get("hour")}:${part.get("minute")}`;
}
