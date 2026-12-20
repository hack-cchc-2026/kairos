import "dotenv/config";
import { eq } from "drizzle-orm";
import { execFileSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "../src/server/db";
import { user } from "../src/server/auth-schema";
import { conversations, tenders } from "../src/server/schema";
import { saveTechnical } from "../src/server/technical-store";
import { publishTender, readFicha } from "../src/server/tender-store";
import { readHome, openWorkspace } from "../src/app/chat/read-workspace";
import { listWorkspaces } from "../src/server/workspace-list";
import { openOffer, writeOffer, offerView } from "../src/server/offer-thread";
import { DEMO_TENDER_ID, demoTender } from "../src/tenders/demo";
import { TENDER_SCHEMA_VERSION } from "../src/tenders/schema";
import { publicTender } from "../src/tenders/rules";
import { completeOffer } from "./complete-offer";
import { confirmDemoBudget } from "./confirm-budget";

const account = async (role: "buyer" | "supplier") => {
  const id = crypto.randomUUID();

  await db.insert(user).values({
    id,
    name: "Cuenta de prueba",
    email: id + "@example.invalid",
    role,
  });

  return id;
};

const conversation = async (userId: string, title: string, updatedAt: Date) => {
  const [row] = await db
    .insert(conversations)
    .values({ userId, title, updatedAt })
    .returning({ id: conversations.id });

  return row.id;
};

beforeAll(() => {
  execFileSync("node_modules/.bin/tsx", ["scripts/seed-demo.ts"]);
});

afterAll(() => db.$client.end());

describe("the home list", () => {
  it("lists a buyer's Licitaciones and leaves out a conversation that stored none", async () => {
    const owner = await account("buyer");

    await conversation(
      owner,
      "Sin licitación",
      new Date("2026-12-01T00:00:00Z"),
    );
    const newer = await conversation(
      owner,
      "Recompra",
      new Date("2026-12-10T00:00:00Z"),
    );

    await db.insert(tenders).values({
      ownerId: owner,
      conversationId: newer,
      schemaVersion: TENDER_SCHEMA_VERSION,
      data: { general: demoTender.general, schedule: demoTender.schedule },
    });

    expect(await listWorkspaces({ userId: owner, agent: "kai" })).toEqual([
      {
        conversationId: newer,
        title: demoTender.general.name,
        entity: demoTender.general.buyer.name,
        code: null,
        // The draft lacks parts and its amount is unconfirmed.
        phase: "preparing",
        closing: demoTender.schedule.closing,
        closed: false,
      },
    ]);
  });

  it("moves a Licitación to its final review once the amount is confirmed and nothing blocks, and keeps its clause changes after publishing", async () => {
    const owner = await account("buyer");
    const chat = await conversation(owner, "Recompra", new Date());
    const [row] = await db
      .insert(tenders)
      .values({
        ownerId: owner,
        conversationId: chat,
        schemaVersion: TENDER_SCHEMA_VERSION,
        data: demoTender,
      })
      .returning({ id: tenders.id });
    const owned = { id: row.id, ownerId: owner };
    const phase = async () =>
      (await listWorkspaces({ userId: owner, agent: "kai" }))[0].phase;
    const [clause] = demoTender.bases.technical;

    expect(await phase()).toBe("preparing");

    await saveTechnical(
      { id: chat, ownerId: owner },
      {
        clauseId: clause.id,
        text: "Texto corregido por la analista.",
        decision: "edit",
        baseRevision: 0,
      },
    );
    const workspace = await openWorkspace(
      { userId: owner, agent: "kai" },
      { kind: "detail", id: chat },
    );
    expect(workspace?.initial?.offer).toBeNull();
    expect(workspace?.initial?.technical?.clauses[0]).toMatchObject({
      id: clause.id,
      wording: "Texto corregido por la analista.",
      history: [{ revision: 1, action: "edit" }],
    });
    await confirmDemoBudget(owned);
    expect(await phase()).toBe("reviewing");

    await publishTender({ ...owned, actor: "kai" });
    expect(await phase()).toBe("published");
    expect((await readFicha(chat))?.technicalChanges).toMatchObject([
      {
        clauseId: clause.id,
        action: "edit",
        writer: "user",
        revision: 1,
        createdAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      },
    ]);
  });

  it("lists a supplier's Ofertas with their phase", async () => {
    const owner = await account("supplier");
    const { conversationId } = await openOffer({
      tenderId: DEMO_TENDER_ID,
      ownerId: owner,
    });

    expect(await listWorkspaces({ userId: owner, agent: "bob" })).toEqual([
      {
        conversationId,
        title: demoTender.general.name,
        entity: demoTender.general.buyer.name,
        code: null,
        phase: "preparing",
        closing: demoTender.schedule.closing,
        closed: false,
      },
    ]);

    for (const write of completeOffer(publicTender(demoTender), 5000)) {
      const view = await offerView(conversationId);
      if (!view) throw new Error("Oferta missing");
      await writeOffer(conversationId, { baseRevision: view.revision, write });
    }

    // The first message renames the conversation; the row keeps the tender's name.
    await db
      .update(conversations)
      .set({ title: "Evalúa si me conviene participar en esta licitación." })
      .where(eq(conversations.id, conversationId));
    const [listing] = await listWorkspaces({ userId: owner, agent: "bob" });
    expect(listing.phase).toBe("reviewing");
    expect(listing.title).toBe(demoTender.general.name);
  });

  it("shows another account nothing", async () => {
    const buyer = await account("buyer");
    const supplier = await account("supplier");

    await conversation(buyer, "Privada", new Date());
    await openOffer({ tenderId: DEMO_TENDER_ID, ownerId: supplier });

    expect(
      await listWorkspaces({ userId: await account("buyer"), agent: "kai" }),
    ).toEqual([]);
    expect(
      await listWorkspaces({ userId: await account("supplier"), agent: "bob" }),
    ).toEqual([]);
  });
});

it("keeps the available catalog separate from each account's open work", async () => {
  const buyer = { userId: await account("buyer"), agent: "kai" } as const;
  const supplier = { userId: await account("supplier"), agent: "bob" } as const;
  expect(await readHome(buyer)).toEqual({ listings: [], available: null });
  const published = { id: DEMO_TENDER_ID };
  expect((await readHome(supplier)).available).toContainEqual(
    expect.objectContaining(published),
  );
  const { conversationId } = await openOffer({
    ownerId: supplier.userId,
    tenderId: DEMO_TENDER_ID,
  });
  const home = await readHome(supplier);
  expect(home.listings).toMatchObject([{ conversationId }]);
  expect(home.available).not.toContainEqual(expect.objectContaining(published));
  const detail = { kind: "detail", id: conversationId } as const;
  expect(await openWorkspace(supplier, detail)).toMatchObject({
    initial: { offer: { tender: published }, technical: null },
  });
  expect(await openWorkspace(buyer, detail)).toBeNull();
  expect(
    await openWorkspace(buyer, { kind: "detail", id: "invalid" }),
  ).toBeNull();
  expect(await openWorkspace(buyer, { kind: "new", key: "1" })).toMatchObject({
    id: null,
    initial: null,
  });
});
