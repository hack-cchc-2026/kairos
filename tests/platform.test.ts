import { afterEach, expect, it, vi } from "vitest";
import { profileFor, profiles } from "../src/profile";
import { viewerOf } from "../src/server/access";
import { runTurn } from "../src/server/agent";
import { cost, liveConfig } from "../src/server/live";
import { RunTrace } from "../src/server/trace";
import { problemIn } from "../src/server/files";
import { fakeModel } from "./fake-model";

vi.mock("../src/server/search", () => ({ searchPages: vi.fn(async () => []) }));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
const price = { inputUsdPerMTok: 1e6, outputUsdPerMTok: 1e6 };

it("requires prices before a live turn and caps spending at 100 USD by default", () => {
  vi.stubEnv("OPENAI_MODEL", "gpt-test");
  vi.stubEnv("OPENAI_API_KEY", "key");
  vi.stubEnv("OPENAI_INPUT_USD_PER_MTOK", "");
  vi.stubEnv("OPENAI_OUTPUT_USD_PER_MTOK", "10");
  expect(() => liveConfig()).toThrow("Falta configurar el modelo.");
  vi.stubEnv("OPENAI_INPUT_USD_PER_MTOK", "2.5");
  vi.stubEnv("SPEND_CAP_USD", "");
  expect(liveConfig()).toEqual({
    model: "gpt-test",
    capUsd: 100,
    price: { inputUsdPerMTok: 2.5, outputUsdPerMTok: 10 },
  });
  vi.stubEnv("SPEND_CAP_USD", "40");
  expect(liveConfig().capUsd).toBe(40);
  expect(
    cost(
      { input: 1_000_000, output: 100_000 },
      { inputUsdPerMTok: 2.5, outputUsdPerMTok: 10 },
    ),
  ).toBe(3.5);
});

it("stops a turn once its spending reaches the remaining budget", async () => {
  const requests = fakeModel(() => ({
    call: "readPages",
    args: { id: "doc", page: 1, offset: 0 },
  }));
  const trace = new RunTrace("run", "kai", "gpt-test");
  // Each fake call uses 12 tokens, priced here at 1 USD each.
  const error = await runTurn(
    {
      conversationId: "c",
      ownerId: "u",
      text: "x",
      history: [],
      files: [],
      artifact: null,
    },
    profiles.kai,
    AbortSignal.timeout(10000),
    () => {},
    "live",
    trace,
    { price, remainingUsd: 30 },
  ).catch((e: unknown) => e);
  expect(problemIn(error)).toMatchObject({
    status: 429,
    message: "Se alcanzó el tope de gasto del modelo.",
  });
  expect(requests).toHaveLength(3);
  expect(cost(trace.usage(), price)).toBe(36);
});

it("assigns the agent from the account role and rejects unknown roles", () => {
  expect(viewerOf({ id: "a", role: "buyer" })).toEqual({
    userId: "a",
    agent: "kai",
  });
  expect(viewerOf({ id: "b", role: "supplier" })).toEqual({
    userId: "b",
    agent: "bob",
  });
  expect(() => viewerOf({ id: "c", role: "admin" })).toThrow();
  expect(() => viewerOf({ id: "d", role: undefined })).toThrow();
  expect(profileFor("buyer").name).toBe("KAI");
  expect(profileFor("supplier").name).toBe("Bob");
});

it("accepts PDFs of up to 200 pages in both agents", () => {
  for (const profile of Object.values(profiles))
    expect(profile.limits.maxPdfPages).toBe(200);
});
