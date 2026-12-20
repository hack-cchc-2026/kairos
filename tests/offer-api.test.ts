import { beforeEach, expect, it, vi } from "vitest";
import { api } from "../src/server/api";
import { authorize, session } from "../src/server/access";
import {
  offerView,
  openOffer,
  sendOffer,
  writeOffer,
} from "../src/server/offer-thread";
import { Rejected } from "../src/tenders/rules";
import { Problem } from "../src/server/files";

vi.mock("../src/server/access", () => ({
  session: vi.fn(),
  authorize: vi.fn(),
}));
vi.mock("../src/server/offer-thread", () => ({
  openOffer: vi.fn(),
  offerView: vi.fn(),
  writeOffer: vi.fn(),
  sendOffer: vi.fn(),
}));

const origin = "http://localhost:3010";
const tenderId = crypto.randomUUID();
const choose = (body: unknown) =>
  api.request("/api/offers", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { origin, "content-type": "application/json" },
  });

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("BETTER_AUTH_URL", origin);
  vi.mocked(session).mockResolvedValue({ userId: "supplier", agent: "bob" });
  vi.mocked(authorize).mockResolvedValue("thread");
});

it("opens the Oferta of the tender the person chooses, for that person", async () => {
  vi.mocked(openOffer).mockResolvedValue({
    offerId: "offer",
    conversationId: "thread",
  });

  const response = await choose({ tenderId });

  expect(response.status).toBe(201);
  expect(await response.json()).toEqual({ conversationId: "thread" });
  expect(openOffer).toHaveBeenCalledWith({ tenderId, ownerId: "supplier" });
});

it("refuses a buyer account and a malformed tender before opening anything", async () => {
  vi.mocked(session).mockResolvedValue({ userId: "buyer", agent: "kai" });

  expect((await choose({ tenderId })).status).toBe(403);

  vi.mocked(session).mockResolvedValue({ userId: "supplier", agent: "bob" });

  expect((await choose({ tenderId: "x" })).status).toBe(400);
  expect((await choose({ tenderId, ownerId: "other" })).status).toBe(400);
  expect(openOffer).not.toHaveBeenCalled();
});

it("shows the Oferta of an owned conversation", async () => {
  vi.mocked(offerView).mockResolvedValue(null);

  const response = await api.request("/api/conversations/thread/offer");

  expect(response.status).toBe(200);
  expect(await response.json()).toBeNull();
  expect(authorize).toHaveBeenCalledWith("supplier", "thread");
  expect(offerView).toHaveBeenCalledWith("thread");
});

const baseRevision = 7;
const save = (body: unknown) =>
  api.request("/api/conversations/thread/offer", {
    method: "PUT",
    body: JSON.stringify(body),
    headers: { origin, "content-type": "application/json" },
  });

it("saves what the person writes in the Oferta of an owned conversation", async () => {
  const write = {
    part: "annexes",
    value: { "anexo-3": { "plazo-dias": 10 } },
  } as const;
  const edit = { baseRevision: 7, write };
  vi.mocked(writeOffer).mockResolvedValue(null);

  const response = await save(edit);

  expect(response.status).toBe(200);
  expect(authorize).toHaveBeenCalledWith("supplier", "thread");
  expect(writeOffer).toHaveBeenCalledWith("thread", edit);
  expect((await save(write)).status).toBe(400);
});

it("returns the paths a refused write must fix", async () => {
  const issues = [
    { path: "annexes.anexo-9", message: "El campo anexo-9 no existe." },
  ];
  vi.mocked(writeOffer).mockRejectedValue(
    new Rejected(422, "La oferta no respeta el formato publicado.", issues),
  );

  const response = await save({
    baseRevision,
    write: { part: "annexes", value: { "anexo-9": {} } },
  });

  expect(response.status).toBe(422);
  expect(await response.json()).toEqual({
    message: "La oferta no respeta el formato publicado.",
    issues,
  });
});

it("refuses a part that is not an Oferta part and a buyer account", async () => {
  expect(
    (await save({ baseRevision, write: { part: "costing", value: {} } }))
      .status,
  ).toBe(400);

  vi.mocked(session).mockResolvedValue({ userId: "buyer", agent: "kai" });

  expect(
    (await save({ baseRevision, write: { part: "doubts", value: [] } })).status,
  ).toBe(403);
  expect(writeOffer).not.toHaveBeenCalled();
});

it("refuses a save from another origin or for a conversation of another account", async () => {
  const write = { baseRevision, write: { part: "doubts", value: [] } };
  const from = (headers: Record<string, string>) =>
    api.request("/api/conversations/thread/offer", {
      method: "PUT",
      body: JSON.stringify(write),
      headers: { "content-type": "application/json", ...headers },
    });

  expect((await from({})).status).toBe(403);
  expect((await from({ origin: "https://evil.example" })).status).toBe(403);

  vi.mocked(authorize).mockRejectedValue(
    new Problem(404, "Conversación no disponible."),
  );

  expect((await save(write)).status).toBe(404);
  expect(writeOffer).not.toHaveBeenCalled();
});

const send = (body: unknown, headers: Record<string, string> = { origin }) =>
  api.request("/api/conversations/thread/offer/submit", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json", ...headers },
  });

it("sends the Oferta of an owned conversation only for its person, from this origin", async () => {
  vi.mocked(sendOffer).mockResolvedValue(null);

  expect((await send({ baseRevision })).status).toBe(200);
  expect(sendOffer).toHaveBeenCalledWith("thread", { baseRevision });
  expect(authorize).toHaveBeenCalledWith("supplier", "thread");

  vi.mocked(sendOffer).mockClear();
  expect((await send({ baseRevision }, {})).status).toBe(403);
  expect((await send({})).status).toBe(400);
  vi.mocked(session).mockResolvedValue({ userId: "buyer", agent: "kai" });
  expect((await send({ baseRevision })).status).toBe(403);
  expect(sendOffer).not.toHaveBeenCalled();
});

it("accepts only acknowledgement ids alongside the read revision", async () => {
  const input = { baseRevision, acknowledgedIds: ["r1", "r2"] };
  vi.mocked(sendOffer).mockResolvedValue(null);
  expect((await send(input)).status).toBe(200);
  expect(sendOffer).toHaveBeenCalledWith("thread", input);
  for (const invalid of [
    { ...input, actor: "user" },
    { ...input, acknowledgedIds: ["r1", "r1"] },
    { ...input, baseRevision: -1 },
    { ...input, acknowledgedIds: [""] },
  ])
    expect((await send(invalid)).status).toBe(400);
  for (const part of ["buyerReview", "bidderReview"])
    expect(
      (
        await save({
          baseRevision,
          write: { part, value: { revision: 1, findings: [] } },
        })
      ).status,
    ).toBe(400);
  vi.mocked(authorize).mockRejectedValue(new Problem(404, "Privado"));
  expect((await send(input)).status).toBe(404);
  expect(sendOffer).toHaveBeenCalledTimes(1);
});
