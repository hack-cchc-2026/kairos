import { openOffer } from "../src/server/offer-thread";
import { admit, complete } from "../src/server/store";
import { DEMO_TENDER_ID } from "../src/tenders/demo";

export async function importedFiles(ownerId: string) {
  const tenderId = DEMO_TENDER_ID;
  const offer = await openOffer({ ownerId, tenderId });
  const requestId = crypto.randomUUID();
  const files = [
    {
      id: crypto.randomUUID(),
      name: "original.pdf",
      originalSha256: "a".repeat(64),
      pages: Array.from(
        { length: 62 },
        (_, i) =>
          "Texto de la página " +
          (i + 1) +
          "\n" +
          "Retiro de material. ".repeat(60),
      ),
    },
    {
      id: crypto.randomUUID(),
      name: "formularios.docx",
      originalSha256: "b".repeat(64),
      pages: ["Anexo 1. Datos de la empresa", "Anexo 3A. Precios unitarios"],
    },
    {
      id: crypto.randomUUID(),
      name: "Respaldo de la empresa.pdf",
      originalSha256: "c".repeat(64),
      pages: ["Uso exclusivo del proveedor"],
    },
  ];
  const turn = await admit(
    offer.conversationId,
    {
      requestId,
      inputHash: "test",
      text: "Antecedentes de la propuesta",
      model: "document-import",
      timeoutMs: 60000,
    },
    files,
  );
  if (turn.duplicate) throw new Error("Expected a new import.");
  await complete(turn.message, {
    text: "Archivos disponibles",
    sources: [
      {
        attachmentId: files[0].id,
        name: files[0].name,
        page: 12,
        quote: "Texto de la página 12",
      },
    ],
    base: null,
    usage: { input: 0, output: 0 },
    costUsd: 0,
  });
  const documents = files.slice(0, 2).map((file, index) => ({
    attachmentId: file.id,
    title: index === 0 ? "Bases de la licitación" : "Formularios y anexos",
    originalSha256: file.originalSha256,
    pageCount: file.pages.length,
    section: index === 0 ? ("bases" as const) : ("annexes" as const),
  }));
  return { ...offer, tenderId, requestId, documents };
}
