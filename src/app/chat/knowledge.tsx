"use client";

import { useEffect, useMemo, useRef, useState, type Ref } from "react";
import {
  ArchiveIcon,
  ChevronRightIcon,
  FileTextIcon,
  LandmarkIcon,
  ListIcon,
  NetworkIcon,
  PilcrowIcon,
  QuoteIcon,
  type LucideIcon,
} from "lucide-react";
import type { Graph, GraphNode, NodeKind } from "@/workspace/model";
import { Button } from "@/components/ui/button";
import { Reference } from "./thread";
import {
  countLine,
  indexGraph,
  kindOrder,
  kinds,
  trail,
  type GraphIndex,
} from "./graph";
import { Diagram } from "./knowledge-canvas";
import type { Open } from "./shell";
import "./knowledge.css";

const icons: Record<NodeKind, LucideIcon> = {
  current: LandmarkIcon,
  previous: ArchiveIcon,
  document: FileTextIcon,
  section: PilcrowIcon,
  passage: QuoteIcon,
};

const parentOf = (index: GraphIndex, node: GraphNode) =>
  trail(index, node.key).at(-2);

function Legend() {
  return (
    <div className="mapKey">
      {kindOrder.map((kind) => (
        <span key={kind} data-kind={kind}>
          <i />
          {kinds[kind].many}
        </span>
      ))}
    </div>
  );
}

function Actions({
  node,
  parent,
  choose,
  onOpen,
}: {
  node: GraphNode;
  parent: GraphNode | undefined;
  choose: (key: string) => void;
  onOpen: Open;
}) {
  const { source, place } = node;
  return (
    <div className="graphLinks">
      {parent && (
        <Button variant="outline" size="sm" onClick={() => choose(parent.key)}>
          <NetworkIcon />
          {parent.label}
        </Button>
      )}
      {source && <Reference source={source} />}
      {place && (
        <Button
          variant="outline"
          size="sm"
          disabled={onOpen === null}
          onClick={() => onOpen?.(place)}
        >
          <FileTextIcon />
          Ver en el documento
        </Button>
      )}
    </div>
  );
}

// The selected node: its kind, title and detail, its Cita and where it reads
// in full.
export function Inspector({
  node,
  index,
  choose,
  onOpen,
  heading,
}: {
  node: GraphNode;
  index: GraphIndex;
  choose: (key: string) => void;
  onOpen: Open;
  heading?: Ref<HTMLHeadingElement>;
}) {
  const Icon = icons[node.kind];
  return (
    <section className="inspector" aria-label="Nodo seleccionado">
      <div className="nodeType" data-kind={node.kind}>
        <Icon />
        {kinds[node.kind].one}
      </div>
      <div aria-live="polite">
        <h3 ref={heading} tabIndex={-1}>
          {node.title}
        </h3>
        {node.detail && <p>{node.detail}</p>}
      </div>
      <Actions
        node={node}
        parent={parentOf(index, node)}
        choose={choose}
        onOpen={onOpen}
      />
    </section>
  );
}

// Every node by kind, the keyboard path to the whole graph.
export function NodeList({
  graph,
  index,
  selected,
  choose,
}: {
  graph: Graph;
  index: GraphIndex;
  selected: string;
  choose: (key: string) => void;
}) {
  const groups = new Map<NodeKind, GraphNode[]>();
  for (const node of graph.nodes) {
    const group = groups.get(node.kind);
    if (group) group.push(node);
    else groups.set(node.kind, [node]);
  }
  return (
    <div className="graphList">
      {kindOrder.flatMap((kind) => {
        const members = groups.get(kind);
        if (!members) return [];
        const Icon = icons[kind];
        const nested = kinds[kind].level === 2;
        return (
          <section key={kind} data-kind={kind}>
            <h3>{kinds[kind].many}</h3>
            {members.map((node) => {
              const parent = nested ? parentOf(index, node) : undefined;
              return (
                <Button
                  key={node.key}
                  variant="ghost"
                  aria-current={node.key === selected ? "true" : undefined}
                  onClick={() => choose(node.key)}
                >
                  <Icon />
                  <span>
                    {parent ? `${parent.label} · ${node.title}` : node.title}
                  </span>
                  <ChevronRightIcon />
                </Button>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}

// The node the view starts on: the Licitación or Oferta itself.
const rootOf = ({ nodes }: Graph) =>
  nodes.find(({ kind }) => kind === "current") ?? nodes[0];

function ListToggle({
  listing,
  toggle,
}: {
  listing: boolean;
  toggle: () => void;
}) {
  return (
    <Button
      variant="ghost"
      size="sm"
      aria-label={listing ? "Ver grafo" : "Ver lista"}
      onClick={toggle}
    >
      {listing ? <NetworkIcon /> : <ListIcon />}
      {listing ? "Grafo" : "Lista"}
    </Button>
  );
}

// The knowledge graph of a Licitación or an Oferta: the canvas, its legend
// and the inspector, or the same nodes as a list.
export function KnowledgeView({
  graph,
  onOpen,
}: {
  graph: Graph;
  onOpen: Open;
}) {
  const index = useMemo(() => indexGraph(graph), [graph]);
  const [chosen, setChosen] = useState<string | null>(null);
  const [listing, setListing] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const refocus = useRef(false);
  const selected = index.nodes.get(chosen ?? "") ?? rootOf(graph);

  // A choice in the list returns to the canvas; focus follows to the
  // inspector so the keyboard does not fall back to the page.
  useEffect(() => {
    if (listing || !refocus.current) return;
    refocus.current = false;
    heading.current?.focus();
  }, [listing]);

  function pick(key: string) {
    refocus.current = true;
    setChosen(key);
    setListing(false);
  }

  if (!selected)
    return (
      <div className="knowledge">
        <div className="mapHeading">
          <h2>Grafo de conocimiento</h2>
        </div>
        <p className="emptyLog">Todavía no hay nodos en el grafo.</p>
      </div>
    );

  return (
    <div className="knowledge">
      <div className="mapHeading">
        <h2>Grafo de conocimiento</h2>
        <ListToggle listing={listing} toggle={() => setListing(!listing)} />
      </div>
      <p className="mapMeta">{countLine(graph)}</p>
      {listing ? (
        <NodeList
          graph={graph}
          index={index}
          selected={selected.key}
          choose={pick}
        />
      ) : (
        <>
          <Diagram index={index} selected={selected.key} choose={setChosen} />
          <Legend />
          <Inspector
            node={selected}
            index={index}
            choose={setChosen}
            onOpen={onOpen}
            heading={heading}
          />
        </>
      )}
    </div>
  );
}
