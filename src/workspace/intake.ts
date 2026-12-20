import type { Thread } from "../shared/contracts";
import type { Stage, StageStatus } from "./model";
import { count } from "./common";

function step(id: string, name: string, status: StageStatus): Stage {
  return { id, name, short: name, status, steps: [] };
}

function processing(files: Thread["files"], closed: boolean) {
  const total = files.length;
  const unread = files.filter((file) => !file.processed);
  if (!unread.length)
    return step(
      "processing",
      count(total, "adjunto procesado", "adjuntos procesados"),
      "done",
    );
  const name = total - unread.length + " de " + total + " procesados";
  if (closed) return step("processing", name, "pending");
  const failed = unread.filter((file) => !file.processing);
  if (!failed.length) return step("processing", name, "current");
  return {
    ...step("processing", name, "review"),
    reason:
      count(failed.length, "adjunto sin procesar", "adjuntos sin procesar") +
      ". Vuelve a procesar el original o adjunta una copia legible.",
  };
}

function intake(thread: Thread, closed: boolean): Stage[] {
  const files = thread.files.filter((file) => file.processed !== undefined);
  const rows: Stage[] = [];
  if (thread.needRegistered)
    rows.push(step("need", "Necesidad registrada", "done"));
  if (!files.length) return rows;
  const reading = processing(files, closed);
  if (!thread.tender && reading.status !== "current")
    rows.push(step("need", "Registrar necesidad", "current"));
  rows.push(
    step(
      "received",
      count(files.length, "adjunto recibido", "adjuntos recibidos"),
      "done",
    ),
    reading,
  );
  return rows;
}

function historical(
  { historicalAmounts: amounts }: Thread,
  closed: boolean,
): Stage[] {
  if (!amounts?.total) return [];
  if (!amounts.remaining)
    return [
      step("historical-amounts", "Montos anteriores confirmados", "done"),
    ];
  if (closed) return [];
  return [
    {
      ...step("historical-amounts", "Montos anteriores", "review"),
      reason:
        count(
          amounts.remaining,
          "monto por confirmar",
          "montos por confirmar",
        ) + ". Revisa las fuentes en la Ficha y responde a KAI.",
    },
  ];
}

function budget(tender: Thread["tender"], closed: boolean): Stage[] {
  const review = tender?.amountReview;
  if (!review) return [];
  if (review.confirmed)
    return [step("budget", "Presupuesto confirmado", "done")];
  if (closed) return [];
  return budgetDecision(review.amount, tender);
}

function budgetDecision(
  amount: number | null,
  tender: Thread["tender"],
): Stage[] {
  if (amount === null && !tender?.data.budget) return [];
  return [
    {
      ...step("budget", "Presupuesto disponible", "review"),
      reason:
        amount === null
          ? "Finanzas debe indicar el presupuesto de la nueva Licitación."
          : "El monto espera tu confirmación en Revisión final.",
    },
  ];
}

function reviewStep(stage: Stage, tender: Thread["tender"]): Stage {
  const last = tender?.lastReview;
  if (stage.status !== "current" || !last) return stage;
  return {
    ...stage,
    reason:
      "Última revisión de KAI · " +
      count(last.blocking, "hallazgo bloqueante", "hallazgos bloqueantes") +
      " y " +
      count(last.warnings, "advertencia", "advertencias") +
      ".",
  };
}

// Retain the graph link and the existing completion rule for the previous tender.
export function buyerPlan(thread: Thread, stages: Stage[]) {
  const closed = thread.tender?.status === "published";
  const start = intake(thread, closed);
  if (!start.length) return stages;
  const blocked =
    start.some((row) => row.status === "current") ||
    (thread.files.every((file) => !file.processed) && thread.files.length > 0);
  const approval = budget(thread.tender, closed);
  const plan = stages.flatMap((stage): Stage[] => {
    if (stage.id === "final")
      return [...approval, reviewStep(stage, thread.tender)];
    if (stage.id !== "opportunity") return [stage];
    const status =
      blocked && stage.status === "current" ? "pending" : stage.status;
    return [
      { ...stage, name: "Reconstruir licitación anterior", status },
      ...historical(thread, closed),
    ];
  });
  return [...start, ...plan];
}
