import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import { session } from "../src/server/access";
import { user } from "../src/server/auth-schema";
import { db } from "../src/server/db";
import { conversations } from "../src/server/schema";
import { admit, complete, context } from "../src/server/store";
import { admitRequest } from "../src/server/turn";
import {
  openingMessage,
  referenceTenders,
} from "../src/tenders/reference-tenders";

vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("../src/server/object-storage", () => ({ objectStorage: () => null }));
vi.mock("../src/server/access", async (load) => ({
  ...(await load<typeof import("../src/server/access")>()),
  session: vi.fn(),
}));
afterAll(() => db.$client.end());
afterEach(() => vi.unstubAllEnvs());
beforeEach(() => vi.stubEnv("AGENT_MODE", "demo"));

const [tender] = referenceTenders;
const documents = [
  { name: "Bases-visadas-" + tender.code + "-texto.pdf", pages: ["a", "b"] },
  { name: "EDA-" + tender.code + ".pdf", pages: ["c"] },
];

async function account(role: "buyer" | "supplier") {
  const userId = crypto.randomUUID();
  await db.insert(user).values({
    id: userId,
    name: "Test",
    email: userId + "@example.invalid",
    role,
  });
  const viewer = { userId, agent: role === "buyer" ? "kai" : "bob" } as const;
  vi.mocked(session).mockResolvedValue(viewer);
  const open = async () => {
    const [row] = await db.insert(conversations).values({ userId }).returning();
    return row.id;
  };
  return { viewer, open };
}
// The earlier conversation where the tender's documents were read.
async function register(chat: string) {
  const turn = await admit(
    chat,
    {
      requestId: crypto.randomUUID(),
      inputHash: crypto.randomUUID(),
      text: "Antecedentes",
      model: "demo",
      timeoutMs: 60000,
    },
    documents.map((file) => ({ ...file, id: crypto.randomUUID() })),
  );
  if (turn.duplicate) throw new Error("Turno repetido.");
  await complete(turn.message, {
    text: "Listo.",
    sources: [],
    usage: { input: 0, output: 0 },
    costUsd: 0,
    base: null,
  });
}
function first(fromTender: string | null, requestId = crypto.randomUUID()) {
  const body = new FormData();
  body.set("requestId", requestId);
  body.set("text", openingMessage(tender));
  if (fromTender) body.set("fromTender", fromTender);
  return new Request("http://localhost/api", {
    method: "POST",
    body,
    headers: { "content-length": "9000" },
  });
}

it("attaches every registered document to the buyer's first message", async () => {
  const buyer = await account("buyer");
  await register(await buyer.open());
  const fresh = await buyer.open();

  const turn = await admitRequest(first(tender.code), fresh, buyer.viewer);

  expect(turn.duplicate).toBe(false);
  const { files } = await context(fresh);
  expect(files.map(({ name, pages }) => ({ name, pages }))).toEqual(
    expect.arrayContaining(documents),
  );
  expect(files).toHaveLength(documents.length);
});

it("does not attach the documents twice when the same request is retried", async () => {
  const buyer = await account("buyer");
  await register(await buyer.open());
  const fresh = await buyer.open();
  const requestId = crypto.randomUUID();

  await admitRequest(first(tender.code, requestId), fresh, buyer.viewer);
  const again = await admitRequest(
    first(tender.code, requestId),
    fresh,
    buyer.viewer,
  );

  expect(again.duplicate).toBe(true);
  expect((await context(fresh)).files).toHaveLength(documents.length);
});

it("starts empty when the message names no tender", async () => {
  const buyer = await account("buyer");
  await register(await buyer.open());
  const fresh = await buyer.open();

  await admitRequest(first(null), fresh, buyer.viewer);

  expect((await context(fresh)).files).toEqual([]);
});

it("refuses a tender the catalog does not list", async () => {
  const buyer = await account("buyer");
  const fresh = await buyer.open();

  await expect(
    admitRequest(first("9999-1-LE99"), fresh, buyer.viewer),
  ).rejects.toThrow();
  expect((await context(fresh)).files).toEqual([]);
});

it("refuses a supplier", async () => {
  const supplier = await account("supplier");
  const fresh = await supplier.open();

  await expect(
    admitRequest(first(tender.code), fresh, supplier.viewer),
  ).rejects.toMatchObject({ status: 403 });
  expect((await context(fresh)).files).toEqual([]);
});
