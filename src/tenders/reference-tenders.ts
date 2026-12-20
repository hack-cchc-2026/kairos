import { z } from "zod";

// The Licitaciones a buyer can start a new one from. The demo offers the
// quebradas tender its buyers loaded, found by the code in its file names.
export const referenceCode = z.enum(["2345-96-LR26"]);
export type ReferenceCode = z.infer<typeof referenceCode>;

export type ReferenceTender = {
  code: ReferenceCode;
  title: string;
  subject: string;
};

export const referenceTenders: ReferenceTender[] = [
  {
    code: "2345-96-LR26",
    title: "Servicio de limpieza de quebradas de la comuna de Las Condes",
    subject: "limpieza de quebradas 2027",
  },
];

export type ReferenceDocument = { name: string; pages: number };
export type ReferenceChoice = ReferenceTender & {
  documents: ReferenceDocument[];
};

export const openingMessage = ({ code, title, subject }: ReferenceTender) =>
  "Quiero crear la licitación de " +
  subject +
  " a partir de la licitación existente " +
  code +
  " · " +
  title +
  ". Usa sus documentos editables y su objetivo como base, y pregúntame solo qué quiero modificar.";
