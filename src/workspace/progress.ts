import type { Stage } from "./model";

export const progress = (stages: Pick<Stage, "status">[]) =>
  `${stages.filter(({ status }) => status === "done").length} de ${stages.length}`;
