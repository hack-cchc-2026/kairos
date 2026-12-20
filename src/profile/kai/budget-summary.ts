import { isPending, type Comparison } from "../../tenders/costing";
import type { Estimate } from "./apu-report";

function comparison(label: string, difference: Comparison["estimated"]) {
  if (isPending(difference)) return label + " pendiente.";
  return (
    label +
    " " +
    clp(difference.previous) +
    " · diferencia " +
    clp(difference.amount)
  );
}

function historyLines(history: Comparison | null) {
  if (!history) return [];
  return [
    comparison("Estimación anterior", history.estimated),
    comparison("Adjudicación anterior", history.awarded),
    ...(history.warning ? [history.warning] : []),
  ];
}
const clp = (value: number) =>
  value.toLocaleString("es-CL", { style: "currency", currency: "CLP" });
function availableLabel(available: number | null) {
  return available === null ? "pendiente" : clp(available);
}
function savingsLine(report: Estimate["report"]) {
  if (report.savings === null) return [];
  const label = report.provisional
    ? "Ahorro potencial provisional"
    : "Ahorro potencial";
  return [
    label + " · " + clp(report.savings) + ". El monto disponible se mantiene.",
  ];
}
export function budgetSummary(report: Estimate["report"]) {
  if (report.total === null)
    return report.subtotal === null
      ? ["Presupuesto referencial pendiente."]
      : ["Subtotal conocido " + clp(report.subtotal) + ". Faltan importes."];
  const status = report.provisional ? "provisional" : "confirmado";
  return [
    "Presupuesto referencial interno " + status + " · " + clp(report.total),
    "Presupuesto disponible · " + availableLabel(report.available),
    ...savingsLine(report),
    ...historyLines(report.history),
  ];
}
