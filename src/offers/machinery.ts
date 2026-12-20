import { companyFact, type CompanyProfile } from "./company";

export type MachineryRequest = { quantity: number; equipment: string };

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();

// «excavadoras» names the «Excavadora» of the Ficha.
const singular = (text: string) => plain(text).replace(/(?:es|s)$/u, "");

// How many machines of the kind the person names the Ficha declares, against
// the number the person says the tender requires. Orientative and private to
// Bob's conversation: it writes nothing and decides nothing, since the
// published Requisito stays pending for the person (ADR 0021, 0060).
export function machineryContrast(
  company: CompanyProfile,
  request: MachineryRequest,
) {
  const kind = singular(request.equipment);
  const matching = (company.machinery ?? []).filter((machine) =>
    plain(machine.equipment).includes(kind),
  );
  const declared = matching.reduce((sum, machine) => sum + machine.quantity, 0);

  return {
    required: request.quantity,
    declared,
    difference: declared - request.quantity,
    facts: matching.flatMap((machine) => {
      const fact = companyFact(company, "machinery." + machine.id);
      return fact ? [fact] : [];
    }),
  };
}

const ask = /^compara la maquinaria:? la licitaci[oó]n pide (\d+) (.+?)\.?$/iu;

// «Compara la maquinaria: la licitación pide 2 excavadoras.» Undefined for
// another message, null for a quantity that is not a positive whole number.
export function machineryRequest(text: string) {
  const match = ask.exec(text.trim());
  if (!match) return undefined;
  const quantity = Number(match[1]);
  return quantity > 0 ? { quantity, equipment: match[2] } : null;
}
