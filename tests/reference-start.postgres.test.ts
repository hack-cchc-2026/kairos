import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { api } from "../src/server/api";
import { db } from "../src/server/db";
import { admit, complete, context } from "../src/server/store";
import { admitRequest } from "../src/server/turn";
import {
  openingMessage,
  referenceTenders,
} from "../src/tenders/reference-tenders";
import { chat, completeTurn, session } from "./turn-setup";

afterAll(() => db.$client.end());
afterEach(() => vi.unstubAllEnvs());
beforeEach(() => {
  vi.stubEnv("AGENT_MODE", "demo");
  vi.stubEnv("POSTHOG_PROJECT_TOKEN", undefined);
});

const [tender] = referenceTenders;
const documents = [
  {
    name: "Bases-visadas-" + tender.code + "-texto.pdf",
    pages: [tender.code + " Limpieza de quebradas.", "Plazo de doce meses."],
  },
  { name: "EDA-" + tender.code + ".pdf", pages: ["Visita a terreno."] },
];

async function register(id: string) {
  const turn = await admit(
    id,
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

function first(
  cookie: string,
  fromTender: string | null,
  requestId = crypto.randomUUID(),
) {
  const body = new FormData();
  body.set("requestId", requestId);
  body.set("text", openingMessage(tender));
  if (fromTender) body.set("fromTender", fromTender);
  return new Request("http://localhost/api", {
    method: "POST",
    body,
    headers: { cookie, "content-length": "9000" },
  });
}

const catalog = "/api/reference-tenders";

it("lists only the signed-in buyer's registered files over HTTP", async () => {
  const owner = await session("buyer");
  const other = await session("buyer");
  await register(await chat(owner.viewer));

  const own = await api.request(catalog, { headers: { cookie: owner.cookie } });
  expect(own.status).toBe(200);
  expect(own.headers.get("cache-control")).toBe("no-store");
  expect(await own.json()).toEqual([
    {
      ...tender,
      documents: documents.map(({ name, pages }) => ({
        name,
        pages: pages.length,
      })),
    },
  ]);

  const empty = await api.request(catalog + "?ownerId=" + owner.viewer.userId, {
    headers: { cookie: other.cookie },
  });
  expect(empty.status).toBe(200);
  expect(await empty.json()).toEqual([]);
});

it("requires a buyer session to read the registered catalog", async () => {
  expect((await api.request(catalog)).status).toBe(401);
  const { cookie } = await session("supplier");
  const denied = await api.request(catalog, { headers: { cookie } });
  expect(denied.status).toBe(403);
});

it("attaches every registered document to the buyer's first message", async () => {
  const { viewer, cookie } = await session("buyer");
  await register(await chat(viewer));
  const fresh = await chat(viewer);

  await completeTurn(first(cookie, tender.code), fresh, viewer);

  const { files } = await context(fresh);
  expect(files.map(({ name, pages }) => ({ name, pages }))).toEqual(
    expect.arrayContaining(documents),
  );
  expect(files).toHaveLength(documents.length);
});

it("does not attach the documents twice when the same request is retried", async () => {
  const { viewer, cookie } = await session("buyer");
  await register(await chat(viewer));
  const fresh = await chat(viewer);
  const requestId = crypto.randomUUID();

  await admitRequest(first(cookie, tender.code, requestId), fresh, viewer);
  const again = await admitRequest(
    first(cookie, tender.code, requestId),
    fresh,
    viewer,
  );

  expect(again.duplicate).toBe(true);
  expect((await context(fresh)).files).toHaveLength(documents.length);
});

it("starts empty when the message names no tender", async () => {
  const { viewer, cookie } = await session("buyer");
  await register(await chat(viewer));
  const fresh = await chat(viewer);

  await admitRequest(first(cookie, null), fresh, viewer);

  expect((await context(fresh)).files).toEqual([]);
});

it("refuses a tender the catalog does not list", async () => {
  const { viewer, cookie } = await session("buyer");
  const fresh = await chat(viewer);

  await expect(
    admitRequest(first(cookie, "9999-1-LE99"), fresh, viewer),
  ).rejects.toThrow(z.ZodError);
  expect((await context(fresh)).files).toEqual([]);
});

it("refuses a supplier", async () => {
  const { viewer, cookie } = await session("supplier");
  const fresh = await chat(viewer);

  await expect(
    admitRequest(first(cookie, tender.code), fresh, viewer),
  ).rejects.toMatchObject({ status: 403 });
  expect((await context(fresh)).files).toEqual([]);
});
