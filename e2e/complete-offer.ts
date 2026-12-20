// Completes a conversation's Oferta as the three area analysts would, so a
// browser test can confirm the prices and send it without a model. It is not
// part of the demo journey. The APU prices are example data.
import "dotenv/config";
import { db } from "../src/server/db";
import { offerOfConversation } from "../src/server/offer-thread";
import { readPublishedTender } from "../src/server/tender-store";
import { readCompanyProfile } from "../src/server/company-store";
import { writeOfferPart, type PartWrite } from "../src/server/offer-store";
import { fillAnnexes } from "../src/offers/fill";
import type { Writer } from "../src/shared/writers";

const toConfirm = {
  pending: {
    role: "bidder" as const,
    reason: "Confirma o corrige el precio unitario que propone el APU.",
  },
};

try {
  const offer = await offerOfConversation(process.argv[2]);
  if (!offer) throw new Error("La conversación no tiene una Oferta.");
  const { tender } = await readPublishedTender(offer.tenderId);
  const company = await readCompanyProfile(offer.ownerId);
  const write = (writer: Writer, part: PartWrite) =>
    writeOfferPart({
      id: offer.id,
      ownerId: offer.ownerId,
      writer,
      write: part,
    });
  const each = <T>(value: T) =>
    Object.fromEntries(tender.items.map((item) => [item.id, value]));

  await write("legal-analyst", (data) => ({
    part: "annexes",
    value: fillAnnexes({
      tender,
      company,
      current: data.annexes ?? {},
      fills: [
        {
          annexId: "anexo-1",
          fieldId: "razon-social",
          from: "ficha",
          path: "identity.legalName",
        },
        {
          annexId: "anexo-1",
          fieldId: "rut",
          from: "ficha",
          path: "identity.rut",
        },
        {
          annexId: "anexo-2",
          fieldId: "maquinaria",
          from: "ficha-rows",
          list: "machinery",
          columns: {
            equipo: "equipment",
            cantidad: "quantity",
            propia: "owned",
          },
        },
        {
          annexId: "anexo-1",
          fieldId: "representante",
          from: "ficha",
          path: "identity.legalRepresentative",
        },
        {
          annexId: "anexo-2",
          fieldId: "obras",
          from: "ficha-rows",
          list: "experience",
          columns: {
            mandante: "client",
            obra: "service",
            termino: "finishedOn",
          },
        },
      ],
    }).annexes,
  }));
  await write("technical-analyst", {
    part: "technical",
    value: Object.fromEntries(
      tender.technicalOffer.map((section) => [
        section.id,
        "Texto de ejemplo para " + section.title + ".",
      ]),
    ),
  });
  await write("technical-analyst", {
    part: "apu",
    value: each({
      supplies: [
        {
          id: "s1",
          kind: "labor",
          description: "Jornal de operario de limpieza",
          unit: "día",
          yield: 0.01,
        },
        {
          id: "s2",
          kind: "material",
          description: "Saco de basura 120 L",
          unit: "un",
          yield: 0.05,
        },
      ],
    }),
  });
  await write("financial-analyst", {
    part: "economic",
    value: each({
      unitPrice: toConfirm,
      prices: {
        s1: {
          kind: "labor",
          unit: "día",
          amount: 42000,
          source: { kind: "user", correctedOn: "2026-12-19" },
        },
        s2: {
          kind: "material",
          unit: "un",
          amount: 1890,
          source: {
            kind: "web",
            url: "https://ferreteria.example/saco-120",
            retrievedOn: "2026-12-19",
          },
        },
      },
      overheadPct: 15,
      profitPct: 10,
    }),
  });
} finally {
  await db.$client.end();
}
