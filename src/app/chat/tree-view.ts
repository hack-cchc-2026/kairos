import type {
  Stage,
  StageStatus,
  Workspace,
  WorkspaceDocument,
} from "@/workspace/model";

// «Pendiente» names a missing datum in the glossary, so a stage not started
// yet reads "Por hacer".
export const statusLabels: Record<StageStatus, string> = {
  done: "Completada",
  current: "Paso actual",
  pending: "Por hacer",
  review: "Por revisar",
};

export { progress } from "@/workspace/progress";

// The opportunity gets its own row with the knowledge graph.
export function planRows({
  agent,
  stages,
}: Pick<Workspace, "agent" | "stages">): Stage[] {
  return stages.map((stage) => {
    if (agent === "KAI" && stage.id === "bases" && stage.status === "current")
      return {
        ...stage,
        reason: "Faltan las Bases administrativas. Pide a KAI que las prepare.",
      };
    return stage;
  });
}

export type Folder = { name: string; documents: WorkspaceDocument[] };

export function folders(documents: WorkspaceDocument[]): Folder[] {
  const byName = new Map<string, WorkspaceDocument[]>();
  for (const document of documents) {
    const folder = byName.get(document.folder);
    if (folder) folder.push(document);
    else byName.set(document.folder, [document]);
  }
  return [...byName].map(([name, documents]) => ({ name, documents }));
}
