import type { Thread } from "../shared/contracts";
import type { OfferView } from "../server/offer-thread";
import type { TechnicalView } from "../server/technical-store";
import type { PublicTender } from "../tenders/schema";
import { bobSide } from "./bob";
import { excerpt, nameOr, newestFirst, type Outline } from "./common";
import { graphOf } from "./graph";
import { kaiSide } from "./kai";
import type { Entry, Graph, Phase, Stage, Workspace } from "./model";
import { isClosed } from "./phase";

// Exactly what the account already receives for one conversation.
export type WorkspaceInput = {
  agent: "KAI" | "Bob";
  title: string;
  thread: Thread;
  offer: OfferView | null;
  technical: TechnicalView | null;
};

// What one agent derives from the parts it may read.
export type Side = {
  phase: Phase;
  // The Licitación's name, pending until someone writes it.
  name: PublicTender["general"]["name"] | undefined;
  entity: string;
  closing: string | null;
  stages: Stage[];
  outlines: Outline[];
  entries: Entry[];
  links: Graph;
};

// The plan, documents, history and graph of one conversation, derived on each
// read. Each agent reads only its own side of the input, so a supplier never
// sees the buyer's private parts and the buyer never sees the supplier's.
export function workspaceOf(input: WorkspaceInput): Workspace {
  const side = input.agent === "KAI" ? kaiSide(input) : bobSide(input);
  // The first message names a conversation; the Licitación names its workspace.
  const title = nameOr(side.name, input.title);
  const short = excerpt(title, 48);

  return {
    agent: input.agent,
    title,
    short,
    entity: side.entity,
    code: null,
    phase: side.phase,
    closing: side.closing,
    closed: isClosed(side.phase),
    stages: side.stages,
    documents: side.outlines.map(({ document }) => document),
    entries: newestFirst(side.entries),
    graph: graphOf(
      { label: short, title, detail: side.entity },
      side.outlines,
      side.links,
    ),
  };
}
