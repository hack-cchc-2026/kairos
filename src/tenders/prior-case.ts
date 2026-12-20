import { tenderCode } from "./history";

export type PriorRequest =
  { by: "code"; code: string } | { by: "subject"; terms: string[] };

const fold = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

const reuse =
  /\b(?:con base (?:a|en)|basad[oa] en|a partir de|reutiliz\w*|igual a|como)\b.*\b(?:anterior|previa|pasada)\b/;

const declined = /[?¿]|\b(?:no|nunca|jamas|tampoco)\b/;

const maxTerms = 3;

const requestWords = new Set([
  "crea",
  "crear",
  "creame",
  "hacer",
  "arma",
  "armar",
  "prepara",
  "preparar",
  "redacta",
  "redactar",
  "genera",
  "generar",
  "elabora",
  "elaborar",
  "quiero",
  "necesito",
  "nueva",
  "nuevo",
  "nuevas",
  "nuevos",
  "licitacion",
  "licitaciones",
  "completa",
  "completo",
  "base",
  "bases",
  "basada",
  "basado",
  "anterior",
  "anteriores",
  "previa",
  "previo",
  "pasada",
  "pasado",
  "ultima",
  "ultimo",
  "misma",
  "mismo",
  "igual",
  "como",
  "partir",
  "desde",
  "todos",
  "todas",
  "todo",
  "toda",
  "documentos",
  "documento",
  "editables",
  "editable",
  "reutiliza",
  "reutilizar",
  "reutilizando",
  "usando",
  "usar",
  "otra",
  "otro",
  "esta",
  "este",
  "para",
  "sobre",
  "unos",
  "unas",
  "servicio",
  "servicios",
  "mantenimiento",
  "mantencion",
  "limpieza",
  "compra",
  "proceso",
  "contratacion",
  "adquisicion",
  "suministro",
  "ficha",
  "anexo",
  "anexos",
  "archivo",
  "archivos",
]);

function bySubject(text: string): PriorRequest | undefined {
  const words = new Set(text.toLowerCase().match(/\p{L}{4,}/gu));
  const terms = [...words].filter((word) => !requestWords.has(fold(word)));
  return terms.length > 0 && terms.length <= maxTerms
    ? { by: "subject", terms }
    : undefined;
}

export function priorRequest(text: string): PriorRequest | undefined {
  const folded = fold(text);
  if (!reuse.test(folded) || declined.test(folded)) return;
  const code = tenderCode.exec(text.toUpperCase())?.[0];
  if (code) return { by: "code", code };
  return bySubject(text);
}
