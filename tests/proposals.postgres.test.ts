import {
  conflictingBases,
  requiredBond,
  waivedBond,
} from "./guarantee-conflict";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { user } from "../src/server/auth-schema";
import { db } from "../src/server/db";
import { technicalHistory, tenders } from "../src/server/schema";
import { decideProposal } from "../src/server/technical-store";
import { readFicha } from "../src/server/tender-store";
import { demoTender } from "../src/tenders/demo";
import type { TenderDocument } from "../src/tenders/schema";
import { seedTechnical } from "./technical-setup";

const ownerId = crypto.randomUUID();
beforeAll(async () => {
  await db.insert(user).values({
    id: ownerId,
    email: ownerId + "@example.invalid",
    role: "buyer",
    name: "Analista",
  });
});
afterAll(() => db.$client.end());

const [economic, experience, technical] = demoTender.criteria.items;
// The weights add up to 95; the previous matrix says 60/25/15.
const short: TenderDocument = {
  ...demoTender,
  previousTender: {
    ...demoTender.previousTender,
    criteria: [
      { name: "Oferta económica", weight: 60 },
      { name: "Experiencia", weight: 25 },
      { name: "Propuesta técnica", weight: 15 },
    ],
  },
  criteria: {
    ...demoTender.criteria,
    items: [economic, { ...experience, weight: 20 }, technical],
  },
};
const key = "criteria-total:criteria.items";

async function seedShort(data: TenderDocument = short) {
  const seeded = await seedTechnical(ownerId);
  const [row] = await db
    .update(tenders)
    .set({ data })
    .where(eq(tenders.id, seeded.row.id))
    .returning();
  return { conversation: seeded.conversation, row };
}

const history = (tenderId: string) =>
  db
    .select()
    .from(technicalHistory)
    .where(
      and(
        eq(technicalHistory.tenderId, tenderId),
        eq(technicalHistory.clauseId, key),
      ),
    );

it("applies an accepted proposal once, records who decided and reviews again", async () => {
  const { conversation, row } = await seedShort();
  const before = await readFicha(conversation.id);
  expect(before?.amountReview?.proposals.map((p) => p.key)).toEqual([key]);
  const decision = {
    baseRevision: row.revision,
    key,
    decision: "accept",
  } as const;

  await expect(
    decideProposal({ ...conversation, ownerId: "other" }, decision),
  ).rejects.toMatchObject({ status: 404 });
  await expect(
    decideProposal(conversation, {
      ...decision,
      baseRevision: row.revision - 1,
    }),
  ).rejects.toMatchObject({ status: 409 });
  const saved = await decideProposal(conversation, decision);
  // The same click on the old revision never applies a stale change.
  await expect(decideProposal(conversation, decision)).rejects.toMatchObject({
    status: 409,
  });

  const [after] = await db.select().from(tenders).where(eq(tenders.id, row.id));
  expect(after.data.criteria?.items.map((item) => item.weight)).toEqual([
    60, 25, 15,
  ]);
  expect(after.data.bases).toEqual(short.bases);
  expect(
    after.data.findings?.some((f) => f.id.startsWith("criteria-total")),
  ).toBe(false);
  expect(await history(row.id)).toEqual([
    expect.objectContaining({
      action: "accept",
      writer: "user",
      revision: saved.revision,
      previous:
        "Oferta económica 60 %, Experiencia 20 %, Propuesta técnica 15 %",
      proposal:
        "Oferta económica 60 %, Experiencia 25 %, Propuesta técnica 15 %",
    }),
  ]);
  const reread = await readFicha(conversation.id);
  expect(reread?.amountReview?.proposals).toEqual([]);
});

it("keeps the draft on reject and stops offering that proposal", async () => {
  const { conversation, row } = await seedShort();
  const saved = await decideProposal(conversation, {
    baseRevision: row.revision,
    key,
    decision: "reject",
  });

  const [after] = await db.select().from(tenders).where(eq(tenders.id, row.id));
  expect(after.data.criteria).toEqual(short.criteria);
  expect(await history(row.id)).toEqual([
    expect.objectContaining({
      action: "reject",
      writer: "user",
      revision: saved.revision,
    }),
  ]);
  const reread = await readFicha(conversation.id);
  expect(reread?.amountReview?.proposals).toEqual([]);
});

it("persists independent decisions on the guarantee warning and the weights", async () => {
  for (const decision of ["reject", "accept"] as const) {
    const { conversation, row } = await seedShort({
      ...short,
      bases: conflictingBases(),
    });
    const bond = "guarantee:a1:a3";
    const first = await decideProposal(conversation, {
      baseRevision: row.revision,
      key: bond,
      decision,
    });
    const remaining = await readFicha(conversation.id);
    expect(remaining?.amountReview?.guaranteeWarnings).toEqual(
      decision === "accept"
        ? []
        : [
            expect.objectContaining({
              description: expect.stringContaining("Legal debe precisar"),
              citations: [
                { path: "bases.administrative.a1.text", quote: requiredBond },
                { path: "bases.administrative.a3.text", quote: waivedBond },
              ],
            }),
          ],
    );
    expect(remaining?.amountReview?.proposals.map((p) => p.key)).toEqual([key]);
    await decideProposal(conversation, {
      baseRevision: first.revision,
      key,
      decision: "accept",
    });
    const [saved] = await db
      .select()
      .from(tenders)
      .where(eq(tenders.id, row.id));
    expect(saved.data.criteria?.items.map((item) => item.weight)).toEqual([
      60, 25, 15,
    ]);
    expect(saved.data.bases).toEqual(
      conflictingBases(decision === "accept" ? requiredBond : waivedBond),
    );
    expect(
      saved.data.findings?.filter((f) => f.id.startsWith("guarantee-")),
    ).toEqual(
      decision === "accept"
        ? []
        : [expect.objectContaining({ severity: "warning", role: "legal" })],
    );
    expect((await readFicha(conversation.id))?.amountReview?.proposals).toEqual(
      [],
    );
    const [event] = await db
      .select()
      .from(technicalHistory)
      .where(
        and(
          eq(technicalHistory.tenderId, row.id),
          eq(technicalHistory.clauseId, bond),
        ),
      );
    expect(event).toMatchObject({
      action: decision,
      writer: "user",
      previous: waivedBond,
      proposal: requiredBond,
    });
  }
});
