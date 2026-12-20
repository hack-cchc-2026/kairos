import type { AmountReview, Ficha } from "@/shared/contracts";
import { isPending } from "@/tenders/costing";
import { buyerRoles } from "@/tenders/schema";
import { fichaSections, roleLabels } from "../ficha-view";
import { tenderLabels } from "../tender-labels";

export function pendingFields(ficha: Ficha) {
  const blocked = new Set(
    ficha.amountReview?.blockerDetails?.map(({ path }) => path),
  );
  const names = new Map<string, string>();

  for (const { title, rows } of fichaSections(ficha)) {
    for (const { label, paths, shown } of rows) {
      paths.forEach((path) => {
        if (shown.kind === "pending" || blocked.has(path))
          names.set(path, title + " · " + label);
      });
    }
  }

  return names;
}

function missingPart(message: string) {
  const part = /^Falta (\w+)\.$/u.exec(message)?.[1];
  const name = part && tenderLabels.get(part);
  return name ? "Completa «" + name + "»." : message;
}

function describe(message: string, field: string | undefined) {
  const owner = buyerRoles.find((role) =>
    message.startsWith("Dato pendiente: " + role + "."),
  );
  if (!owner) return missingPart(message);
  const detail = message.slice(message.indexOf(".") + 1).trim();
  const label = (field ?? "Dato pendiente") + " · " + roleLabels[owner];
  return detail ? label + ". " + detail : label;
}

export function blockerLabels(
  review: AmountReview,
  fields?: ReadonlyMap<string, string>,
) {
  const names = new Map(tenderLabels);
  fields?.forEach((name, path) => names.set(path, name));
  for (const kind of ["technical", "administrative"] as const) {
    review.bases?.[kind].forEach(({ title, text }, index) => {
      if (isPending(text)) names.set(`bases.${kind}.${index}.text`, title);
    });
  }
  const details = review.blockerDetails ?? [];
  return review.blockers.map((message, index) =>
    describe(message, names.get(details[index]?.path)),
  );
}
