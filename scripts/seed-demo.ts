import "dotenv/config";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { signUpOpen } from "../src/server/sign-up";
import { db } from "../src/server/db";
import { user } from "../src/server/auth-schema";
import { tenders } from "../src/server/schema";
import {
  DEMO_BUYER,
  DEMO_PUBLISHED_AT,
  DEMO_TENDER_ID,
  demoTender,
} from "../src/tenders/demo";
import { publishIssues } from "../src/tenders/rules";
import { TENDER_SCHEMA_VERSION, tenderDocument } from "../src/tenders/schema";

const [email] = z
  .tuple([z.email()])
  .or(z.tuple([]))
  .parse(process.argv.slice(2));
const data = tenderDocument.parse(
  email
    ? {
        ...demoTender,
        general: {
          ...demoTender.general,
          name: "Servicio de limpieza de quebradas (demo de entrega)",
        },
      }
    : demoTender,
);
const issues = publishIssues(data, new Date(DEMO_PUBLISHED_AT));

if (issues.length > 0)
  throw new Error(
    "La licitación de ejemplo no es publicable: " + JSON.stringify(issues),
  );

const deliveryId = "d2e299a9-cd40-4bb0-96ee-07b646c61cc5";

async function target(email: string | undefined) {
  if (email) {
    const [buyer] = await db
      .select({ id: user.id })
      .from(user)
      .where(and(eq(user.email, email), eq(user.role, "buyer")));
    if (!buyer) throw new Error("Se requiere una cuenta compradora existente.");
    return { id: deliveryId, ownerId: buyer.id };
  }
  const origin = process.env.BETTER_AUTH_URL;
  if (origin && !signUpOpen(origin))
    throw new Error("Usa npm run db:seed -- <correo del comprador>.");
  await db.insert(user).values(DEMO_BUYER).onConflictDoNothing();
  return { id: DEMO_TENDER_ID, ownerId: DEMO_BUYER.id };
}

try {
  const { id, ownerId } = await target(email);

  await db
    .insert(tenders)
    .values({
      id,
      ownerId,
      status: "published",
      schemaVersion: TENDER_SCHEMA_VERSION,
      data,
      publishedAt: new Date(DEMO_PUBLISHED_AT),
    })
    .onConflictDoNothing({ target: tenders.id });
  const [saved] = await db
    .select({ ownerId: tenders.ownerId, status: tenders.status })
    .from(tenders)
    .where(eq(tenders.id, id));
  if (saved.ownerId !== ownerId || saved.status !== "published")
    throw new Error("El ejemplo existente no corresponde a este comprador.");
  process.stdout.write(id + "\n");
} finally {
  await db.$client.end();
}
