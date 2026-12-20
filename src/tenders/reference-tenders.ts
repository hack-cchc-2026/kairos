import { z } from "zod";

// The Licitaciones a buyer can start a new one from. The demo offers the
// quebradas tender its buyers loaded, found by the code in its file names.
export const referenceCode = z.enum(["2345-96-LR26"]);
export type ReferenceCode = z.infer<typeof referenceCode>;

export type ReferenceTender = { code: ReferenceCode; title: string };

export const referenceTenders: ReferenceTender[] = [
  {
    code: "2345-96-LR26",
    title: "Servicio de limpieza de quebradas de la comuna de Las Condes",
  },
];

export type ReferenceDocument = { name: string; pages: number };
export type ReferenceChoice = ReferenceTender & {
  documents: ReferenceDocument[];
};

// The first message of the conversation. It names the previous tender and the
// 2027 quebradas need, which is what KAI registers to open its guided interview.
export const openingMessage = ({ code, title }: ReferenceTender) =>
  "Quiero crear la licitación de limpieza de quebradas 2027 a partir de la licitación existente " +
  code +
  " · " +
  title +
  ". Usa todos sus documentos como base y pregúntame solo lo que necesites saber.";
