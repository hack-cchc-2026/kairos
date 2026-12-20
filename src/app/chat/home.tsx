import { useId } from "react";
import {
  ChevronRightIcon,
  CircleCheckIcon,
  CircleDotIcon,
  CircleIcon,
  type LucideIcon,
} from "lucide-react";
import type { TenderSummary } from "@/server/offer-thread";
import type { Listing, Phase } from "@/workspace/model";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { AppHeader } from "../app-header";
import { Choose } from "../tenders/choose";
import { Account } from "./account";
import { AgentIcon } from "./agent-icon";
import {
  closingLabel,
  homeSections,
  emptyLists,
  phaseLabels,
} from "./home-view";
import { shown } from "./offer-values";
import { sides, type Agent } from "./sides";
import "./home.css";

const phaseIcons: Record<Phase, LucideIcon> = {
  preparing: CircleIcon,
  reviewing: CircleDotIcon,
  published: CircleCheckIcon,
  sent: CircleCheckIcon,
};

function Row({ listing }: { listing: Listing }) {
  const Icon = phaseIcons[listing.phase];
  const meta = [listing.entity, listing.code].filter(Boolean).join(" · ");
  return (
    <Button asChild variant="ghost" className="tender">
      <a href={"/chat?id=" + listing.conversationId}>
        <span className="projectName">
          <b>{listing.title}</b>
          {meta && <span>{meta}</span>}
        </span>
        <span className={"phaseLabel " + listing.phase}>
          <Icon aria-hidden />
          {phaseLabels[listing.phase]}
        </span>
        <span className="date">{closingLabel(listing.closing)}</span>
        <ChevronRightIcon aria-hidden />
      </a>
    </Button>
  );
}

function Section({ title, listings }: { title: string; listings: Listing[] }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <div className="listTitle">
        <h2 id={id}>{title}</h2>
        <span>Fecha de cierre</span>
      </div>
      {listings.map((listing) => (
        <Row key={listing.conversationId} listing={listing} />
      ))}
    </section>
  );
}

function Nothing({ agent }: { agent: Agent }) {
  const { empty, hint } = emptyLists[agent];
  return (
    <Empty className="homeEmpty">
      <EmptyHeader>
        <EmptyTitle>{empty}</EmptyTitle>
        <EmptyDescription>{hint}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

// A published Licitación the supplier can answer: choosing it opens its Oferta.
function Open({ tender }: { tender: TenderSummary }) {
  const closing = closingLabel(tender.closing);
  return (
    <li className="tender available">
      <span className="projectName">
        <b>{shown(tender.name)}</b>
        <span>{tender.buyer}</span>
      </span>
      <span className="date">{closing && "Cierre " + closing}</span>
      <Choose tenderId={tender.id} />
    </li>
  );
}

function Available({ tenders }: { tenders: TenderSummary[] }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <div className="listTitle">
        <h2 id={id}>Disponibles para postular</h2>
      </div>
      {tenders.length > 0 ? (
        <ul>
          {tenders.map((tender) => (
            <Open key={tender.id} tender={tender} />
          ))}
        </ul>
      ) : (
        <p className="availableNone">
          No hay licitaciones disponibles para postular.
        </p>
      )}
    </section>
  );
}

export function Home({
  agent,
  listings,
  available,
}: {
  agent: Agent;
  listings: Listing[];
  available: TenderSummary[] | null;
}) {
  const { wordmark } = sides[agent];
  const sections = homeSections(listings);
  return (
    <div className="shell home">
      <AppHeader
        start={
          <>
            <Account
              inHeader
              disabled={false}
              summary=""
              supplier={agent === "Bob"}
            />
            <span className="brand">
              <AgentIcon agent={agent} size={wordmark ? 44 : 29} />
              {!wordmark && <b>{agent}</b>}
            </span>
          </>
        }
      />
      <main>
        <div className="listing">
          <h1>Mis licitaciones</h1>
          {sections.length > 0 ? (
            sections.map((section) => (
              <Section key={section.title} {...section} />
            ))
          ) : (
            <Nothing agent={agent} />
          )}
          {available !== null && <Available tenders={available} />}
        </div>
      </main>
    </div>
  );
}
