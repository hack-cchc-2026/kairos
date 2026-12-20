import type { Outline } from "./common";
import type { Stage, StageStatus, Step } from "./model";

// One row of an agent's plan. A stage is done only because of a stored fact,
// and needs the person again only while something stored waits for them.
// Steps are the first three sections of the stage's document, optionally only
// those whose id starts with `prefix`.
export type Rule<C> = {
  id: string;
  name: string;
  short: string;
  steps: { document: string; prefix?: string } | null;
  done: (context: C) => boolean;
  waiting: (context: C) => string | null;
};

const stepStatus = {
  done: "done",
  current: "current",
  review: "pending",
  pending: "pending",
} satisfies Record<StageStatus, Step["status"]>;

function stepsOf<C>(
  { steps }: Rule<C>,
  outlines: Outline[],
  status: StageStatus,
): Step[] {
  if (!steps) return [];

  const { document, prefix = "" } = steps;
  const sections =
    outlines.find((outline) => outline.document.id === document)?.sections ??
    [];

  return sections
    .filter((section) => section.id.startsWith(prefix))
    .slice(0, 3)
    .map((section) => ({
      title: section.title,
      status: stepStatus[status],
      place: { document, section: section.id },
    }));
}

// A waiting stage outranks a done one, as in the demo. The first stage neither
// done nor waiting is the current one. With nothing stored yet (no Licitación
// or Oferta) no stage is done or waiting. A closed Licitación or Oferta waits for
// nothing and has no current stage.
export function stagesOf<C>(
  rules: Rule<C>[],
  context: C | null,
  outlines: Outline[],
  closed: boolean,
): Stage[] {
  const settled = rules.map((rule) => ({
    rule,
    done: context !== null && rule.done(context),
    reason: closed || context === null ? null : rule.waiting(context),
  }));
  const current = closed
    ? -1
    : settled.findIndex(({ done, reason }) => !done && reason === null);

  return settled.map(({ rule, done, reason }, index) => {
    const status: StageStatus =
      reason !== null
        ? "review"
        : done
          ? "done"
          : index === current
            ? "current"
            : "pending";
    const stage: Stage = {
      id: rule.id,
      name: rule.name,
      short: rule.short,
      status,
      steps: stepsOf(rule, outlines, status),
    };

    if (reason !== null) stage.reason = reason;

    return stage;
  });
}
