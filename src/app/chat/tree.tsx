import { useId, type ReactNode } from "react";
import {
  ChevronRightIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  CircleDotIcon,
  CircleIcon,
  FolderIcon,
  HistoryIcon,
  NetworkIcon,
  type LucideIcon,
} from "lucide-react";
import type {
  Place,
  Stage,
  StageStatus,
  Workspace,
  WorkspaceDocument,
} from "@/workspace/model";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Separator } from "@/components/ui/separator";
import { progressLabel } from "./progress";
import { icons } from "./documents";
import type { ViewTab } from "./shell";
import { folders, planRows, progress, statusLabels } from "./tree-view";

const dots = {
  done: CircleCheckIcon,
  current: CircleDotIcon,
  pending: CircleIcon,
  review: CircleAlertIcon,
} satisfies Record<StageStatus, LucideIcon>;

function Dot({ status }: { status: StageStatus }) {
  const Icon = dots[status];
  return (
    <span className={"dot " + status} aria-hidden>
      <Icon />
    </span>
  );
}

type Visit = (place: Place) => void;
type Lock = (document: string) => boolean;

// A row that opens one of the two views that are no document: the knowledge
// graph from the opportunity, and the Actividad.
function ViewRow({
  view,
  className,
  selected,
  locked,
  openView,
  children,
}: {
  view: ViewTab;
  className: string;
  selected: string | null;
  locked: Lock;
  openView: (view: ViewTab) => void;
  children: ReactNode;
}) {
  return (
    <SidebarMenuButton
      className={className}
      aria-pressed={selected === view}
      disabled={locked(view)}
      onClick={() => openView(view)}
    >
      {children}
    </SidebarMenuButton>
  );
}

// One stage of the plan. Its name opens and closes its steps; a step opens
// its place in a document.
function StageRow({
  stage,
  locked,
  visit,
}: {
  stage: Stage;
  locked: Lock;
  visit: Visit;
}) {
  const status = statusLabels[stage.status];
  if (stage.steps.length === 0 && !stage.reason)
    return (
      <p className={"step " + stage.status}>
        <Dot status={stage.status} />
        <span>
          {stage.name}
          <span className="sr-only"> · {status}</span>
        </span>
      </p>
    );
  return (
    <Collapsible
      defaultOpen={stage.status === "current" || stage.status === "review"}
      className={"step " + stage.status}
    >
      <CollapsibleTrigger asChild>
        <SidebarMenuButton
          className="stage"
          aria-label={`${stage.name} · ${status}`}
        >
          <Dot status={stage.status} />
          <span>{stage.name}</span>
          <ChevronRightIcon className="chev" aria-hidden />
        </SidebarMenuButton>
      </CollapsibleTrigger>
      <CollapsibleContent className="branch sub">
        {stage.reason && <p className="reason">{stage.reason}</p>}
        {stage.steps.map((step) => (
          <SidebarMenuButton
            key={step.place.document + "/" + step.place.section}

            disabled={locked(step.place.document)}
            onClick={() => visit(step.place)}
          >
            <Dot status={step.status} />
            <span>{step.title}</span>
          </SidebarMenuButton>
        ))}
      </CollapsibleContent>
    </Collapsible>
  );
}

function FolderRow({
  name,
  documents,
  selected,
  locked,
  visit,
}: {
  name: string;
  documents: WorkspaceDocument[];
  selected: string | null;
  locked: Lock;
  visit: Visit;
}) {
  return (
    <Collapsible defaultOpen>
      <CollapsibleTrigger asChild>
        <SidebarMenuButton className="folder">
          <ChevronRightIcon className="chev" aria-hidden />
          <FolderIcon aria-hidden />
          <span>{name}</span>
        </SidebarMenuButton>
      </CollapsibleTrigger>
      <CollapsibleContent className="branch">
        {documents.map(({ id, title, icon }) => {
          const Icon = icons[icon];
          const open = id === selected;
          return (
            <SidebarMenuButton
              key={id}
              data-document={id}
              aria-current={open ? "true" : undefined}
              disabled={locked(id)}
              onClick={() => visit({ document: id })}
            >
              <Icon aria-hidden />
              <span>{title}</span>
            </SidebarMenuButton>
          );
        })}
      </CollapsibleContent>
    </Collapsible>
  );
}

// "Plan de trabajo" and the documents of one Licitación or Oferta. While the
// workspace is locked only the open document stays reachable.
export function Tree({
  activity,
  working,
  workspace,
  selected,
  disabled,
  visit,
  openView,
}: {
  activity?: string | null;
  working?: boolean;
  workspace: Workspace;
  selected: string | null;
  disabled: boolean;
  visit: Visit;
  openView: (view: ViewTab) => void;
}) {
  const plan = useId();
  const files = useId();
  const locked: Lock = (document) => disabled && document !== selected;
  const views = { selected, locked, openView };
  return (
    <div className="tree">
      <section aria-labelledby={plan}>
        <h2 id={plan}>
          Plan de trabajo<small>{progress(workspace.stages)}</small>
        </h2>
        {working && activity && (
          <p className="px-3 pb-2 text-sm text-muted-foreground">
            {progressLabel(activity)}
          </p>
        )}
        <SidebarMenu aria-labelledby={plan}>
          {planRows(workspace).map((stage) => (
            <SidebarMenuItem key={stage.id}>
              {stage.id === "opportunity" ? (
                <ViewRow
                  view="knowledge"
                  className="opportunityStage"
                  {...views}
                >
                  <Dot status={stage.status} />
                  <span>
                    {stage.name}
                    <span className="sr-only">
                      {" · " + statusLabels[stage.status]}
                    </span>
                  </span>
                  <NetworkIcon aria-hidden />
                </ViewRow>
              ) : (
                <StageRow stage={stage} locked={locked} visit={visit} />
              )}
            </SidebarMenuItem>
          ))}
          <SidebarMenuItem>
            <ViewRow view="history" className="historyItem" {...views}>
              <HistoryIcon aria-hidden />
              <span>Actividad</span>
              <small>{workspace.entries.length}</small>
            </ViewRow>
          </SidebarMenuItem>
        </SidebarMenu>
      </section>
      <Separator />
      <section aria-labelledby={files}>
        <h2 id={files}>
          Documentos de la licitación<small>{workspace.documents.length}</small>
        </h2>
        <SidebarMenu aria-labelledby={files}>
          {folders(workspace.documents).map(({ name, documents }) => (
            <SidebarMenuItem key={name}>
              <FolderRow
                name={name}
                documents={documents}
                selected={selected}
                locked={locked}
                visit={visit}
              />
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </section>
    </div>
  );
}
