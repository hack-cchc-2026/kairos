import { execFileSync } from "node:child_process";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { saveReview } from "../src/server/offer-store";
import { db } from "../src/server/db";
import { user } from "../src/server/auth-schema";
import {
  openOffer,
  offerOfConversation,
  writeOffer,
} from "../src/server/offer-thread";
import { saveCompanyProfile } from "../src/server/company-store";
import { DEMO_TENDER_ID, demoTender } from "../src/tenders/demo";
import { material } from "../src/offers/reviews";
import { publicTender } from "../src/tenders/rules";
import { runTurn } from "../src/server/agent";
import { profiles } from "../src/profile";
import { noPaidCalls } from "../src/profile/schemas";
import { readReviewMaterial, recordReview } from "../src/profile/bob/reviews";
import { fakeModel, answered, type ModelRequest } from "./fake-model";
import { completeOffer } from "./complete-offer";

beforeAll(() => {
  execFileSync("node_modules/.bin/tsx", ["scripts/seed-demo.ts"]);
});
afterAll(() => db.$client.end());
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
async function ready() {
  const ownerId = crypto.randomUUID();
  await db.insert(user).values({
    id: ownerId,
    name: "Supplier",
    email: ownerId + "@example.invalid",
    role: "supplier",
  });
  await saveCompanyProfile(ownerId, { identity: { phone: "private-phone" } });
  const { conversationId } = await openOffer({
    ownerId,
    tenderId: DEMO_TENDER_ID,
  });
  let baseRevision = 0;
  for (const write of completeOffer(publicTender(demoTender), 1000))
    await writeOffer(conversationId, { baseRevision: baseRevision++, write });
  await writeOffer(conversationId, {
    baseRevision,
    write: { part: "doubts", value: ["private-doubt"] },
  });
  return { ownerId, conversationId };
}
function context(
  { ownerId, conversationId }: Awaited<ReturnType<typeof ready>>,
  subagent: "buyer-advocate" | "bidder-advocate" | "legal-analyst",
) {
  return {
    caller: { agent: "bob" as const, subagent },
    conversation: { ownerId, id: conversationId },
    signal: AbortSignal.timeout(10000),
    files: [],
    paid: noPaidCalls,
  };
}
const finding = {
  id: "missing",
  severity: "admissibility",
  description: "Falta la declaración",
  paths: ["tender.requisites.0"],
};
const warning = {
  id: "margin",
  severity: "warning",
  description: "Margen privado",
  paths: ["company.identity.phone", "offer.apu.p1"],
};
const report = { findings: [finding] };
it("requires its own read and rejects inventions, foreign data and stale writes", async () => {
  const input = await ready();
  const buyer = context(input, "buyer-advocate");
  const bidder = context(input, "bidder-advocate");
  await expect(recordReview.run(report, buyer)).resolves.toHaveProperty(
    "refused",
  );
  await expect(
    readReviewMaterial.run({}, context(input, "legal-analyst")),
  ).resolves.toHaveProperty("refused");
  await expect(
    readReviewMaterial.run(
      {},
      context({ ...input, ownerId: "other" }, "bidder-advocate"),
    ),
  ).resolves.toHaveProperty("refused");
  await readReviewMaterial.run({}, buyer);
  await readReviewMaterial.run({}, bidder);
  await expect(recordReview.run(report, bidder)).resolves.toHaveProperty(
    "refused",
  );
  for (const path of [
    "offer.apu.p1",
    "company.identity.phone",
    "offer.bidderReview",
    "tender.costing",
    "tender.requisites.99",
    "tender.general",
    "tender.annexes.0.fields.99",
    "tender.annexes.0.fields.3",
    "tender.constructor",
  ]) {
    const bad = { ...finding, paths: [path] };
    await expect(
      recordReview.run({ findings: [bad] }, buyer),
    ).resolves.toMatchObject({ issues: [{ path }] });
  }
  await expect(
    recordReview.run({ findings: [finding, finding] }, buyer),
  ).rejects.toThrow();
  await expect(
    recordReview.run({ findings: [{ ...finding, quote: "fake" }] }, buyer),
  ).rejects.toThrow();
  await writeOffer(input.conversationId, {
    baseRevision: 5,
    write: { part: "doubts", value: [] },
  });
  await expect(recordReview.run(report, buyer)).resolves.toHaveProperty(
    "refused",
  );
  expect(await offerOfConversation(input.conversationId)).toMatchObject({
    revision: 6,
    contentRevision: 6,
  });
});
function script(request: ModelRequest) {
  if (request.tools.includes("delegate"))
    return answered(request)
      ? { text: "Listo" }
      : {
          calls: ["buyer-advocate", "bidder-advocate"].map((subagent) => ({
            call: "delegate",
            args: { subagent, task: "private-task" },
          })),
        };
  if (!answered(request)) return { call: "readReviewMaterial", args: {} };
  if (
    request.messages.some((m) =>
      m.tool_calls?.some((t) => t.function.name === "recordReview"),
    )
  )
    return { text: "Informe privado" };
  return {
    call: "recordReview",
    args: request.system.includes("Comité evaluador")
      ? report
      : { findings: [warning] },
  };
}
// A peer can save between the two reads (ADR 0093). Each report must
// name exactly the snapshot its own reviewer received from the server.
function readRevision(calls: ModelRequest[], committee: boolean) {
  const request = calls.find(
    (call) =>
      call.system.includes("Comité evaluador") === committee && answered(call),
  );
  const snapshot = material.parse(
    JSON.parse(request?.messages.at(-1)?.content ?? "null"),
  );
  expect(snapshot.part).toBe(committee ? "buyerReview" : "bidderReview");
  return snapshot.revision;
}

it("runs both real graphs without passing the task, file index or peer data", async () => {
  const input = await ready();
  const requests = fakeModel(script);
  const result = await runTurn(
    {
      ...input,
      text: "private-chat",
      files: [{ id: "secret", name: "private-file", pages: ["secret"] }],
      history: [],
      artifact: null,
    },
    profiles.bob,
    AbortSignal.timeout(10000),
    () => {},
    "live",
  );
  expect(result.text).toBe("Listo");
  const calls = requests.filter((r) => !r.tools.includes("delegate"));
  expect(calls.length).toBe(6);
  for (const call of calls)
    expect(call.tools).toEqual(["readReviewMaterial", "recordReview"]);
  expect(JSON.stringify(calls)).not.toMatch(
    /private-task|private-chat|private-file|referenceBudget|buyerReview\\":|bidderReview\\":/,
  );
  const committee = JSON.stringify(
    calls.filter((r) => r.system.includes("Comité evaluador")),
  );
  expect(committee).toContain("Constructora de ejemplo");
  expect(committee).not.toMatch(
    /private-phone|private-doubt|Insumo de prueba|Margen privado/,
  );
  expect(JSON.stringify(calls)).toContain("private-phone");
  const buyer = readRevision(calls, true);
  const bidder = readRevision(calls, false);
  expect(Math.min(buyer, bidder)).toBe(5);
  expect(Math.max(buyer, bidder)).toBeLessThanOrEqual(6);
  expect(await offerOfConversation(input.conversationId)).toMatchObject({
    revision: 7,
    contentRevision: 5,
    data: {
      buyerReview: {
        revision: buyer,
        findings: [
          {
            id: "missing",
            evidence: [
              {
                path: finding.paths[0],
                quote: expect.stringContaining("Declaración jurada"),
              },
            ],
          },
        ],
      },
      bidderReview: {
        revision: bidder,
        findings: [
          {
            id: "margin",
            evidence: [
              { quote: "private-phone" },
              { quote: expect.stringContaining("Insumo de prueba") },
            ],
          },
        ],
      },
    },
  });
});

it.each(["user", "bob", "legal-analyst", "bidder-advocate"] as const)(
  "refuses a committee report written by %s under the lock",
  async (writer) => {
    const { conversationId, ownerId } = await ready();
    const offer = await offerOfConversation(conversationId);
    if (!offer) throw new Error("Missing Oferta");
    await expect(
      saveReview({
        id: offer.id,
        ownerId,
        writer,
        part: "buyerReview",
        review: { revision: offer.revision, findings: [] },
        signal: AbortSignal.timeout(10000),
      }),
    ).rejects.toMatchObject({ status: 403 });
    expect((await offerOfConversation(conversationId))?.revision).toBe(
      offer.revision,
    );
  },
);

it("cannot relabel an earlier read by reading again in the same delegation", async () => {
  const input = await ready();
  const buyer = context(input, "buyer-advocate");
  await readReviewMaterial.run({}, buyer);
  await writeOffer(input.conversationId, {
    baseRevision: 5,
    write: { part: "doubts", value: [] },
  });
  await expect(readReviewMaterial.run({}, buyer)).resolves.toHaveProperty(
    "refused",
  );
  await expect(recordReview.run(report, buyer)).resolves.toHaveProperty(
    "refused",
  );
});
it.each(["readOffer", "readCompanyProfile", "writeTechnicalOffer", "delegate"])(
  "denies committee dispatch of %s",
  async (call) => {
    const input = await ready();
    fakeModel((r) =>
      r.system.includes("Comité evaluador")
        ? { call, args: {} }
        : {
            call: "delegate",
            args: { subagent: "buyer-advocate", task: "test" },
          },
    );
    await expect(
      runTurn(
        { ...input, text: "review", history: [], files: [], artifact: null },
        profiles.bob,
        AbortSignal.timeout(10000),
        () => {},
        "live",
      ),
    ).rejects.toThrow(/Tool denied/);
  },
);

import { eq } from "drizzle-orm";
import { offerHistory } from "../src/server/schema";
import { offerView, sendOffer } from "../src/server/offer-thread";
import { receivedOffers } from "../src/server/received-offers";
import { DEMO_BUYER } from "../src/tenders/demo";
async function reviewBoth(input: Awaited<ReturnType<typeof ready>>) {
  const buyer = context(input, "buyer-advocate");
  const bidder = context(input, "bidder-advocate");
  await readReviewMaterial.run({}, buyer);
  await recordReview.run(
    {
      findings: [
        finding,
        { ...finding, id: "field", paths: ["tender.annexes.0.fields.0"] },
      ],
    },
    buyer,
  );
  const material = await readReviewMaterial.run({}, bidder);
  expect(JSON.stringify(material)).not.toContain(finding.description);
  await recordReview.run({ findings: [warning] }, bidder);
}
it("requires every current admissibility id and audits only the winning submission", async () => {
  const input = await ready();
  const { conversationId } = input;
  await reviewBoth(input);
  const view = await offerView(conversationId);
  expect(view?.issues.map((i) => i.path)).toEqual([
    "buyerReview.missing",
    "buyerReview.field",
  ]);
  const send = (acknowledgedIds: string[]) =>
    sendOffer(conversationId, { baseRevision: 7, acknowledgedIds });
  for (const ids of [
    [],
    ["missing"],
    ["field"],
    ["field", "missing", "margin"],
    ["field", "missing", "bad"],
    ["field", "missing", "field"],
  ])
    await expect(send(ids)).rejects.toMatchObject({ status: 422 });
  const ids = ["field", "missing"];
  const results = await Promise.allSettled([send(ids), send(ids)]);
  expect(results.map((r) => r.status).sort()).toEqual([
    "fulfilled",
    "rejected",
  ]);
  const sent = await offerView(conversationId);
  if (!sent) throw new Error("Missing Oferta");
  expect(sent).toMatchObject({ status: "submitted", revision: 8, issues: [] });
  const history = await db
    .select()
    .from(offerHistory)
    .where(eq(offerHistory.offerId, sent.id))
    .orderBy(offerHistory.revision);
  expect(history).toHaveLength(8);
  expect(history.at(-1)).toMatchObject({
    part: "submit",
    writer: "user",
    accountId: input.ownerId,
    acknowledgedIds: ids,
    createdAt: new Date(sent.submittedAt ?? ""),
  });
  const received = (await receivedOffers(DEMO_BUYER.id)).find(
    (o) => o.id === sent.id,
  );
  expect(received).toMatchObject({
    total: 130320000,
    tenderId: DEMO_TENDER_ID,
  });
  expect(JSON.stringify(received)).not.toMatch(
    /private-|Review|admissibility|Margen privado|Falta la declaración|Insumo de prueba/,
  );
});
it("distinguishes an obsolete base from two stale reports even after a no-op edit", async () => {
  const input = await ready();
  const { conversationId } = input;
  await reviewBoth(input);
  const view = await writeOffer(conversationId, {
    baseRevision: 7,
    write: { part: "doubts", value: ["private-doubt"] },
  });
  expect(view?.issues.map((i) => i.message)).toEqual([
    expect.stringContaining("vencida"),
    expect.stringContaining("vencida"),
  ]);
  const acknowledgedIds = ["field", "missing"];
  await expect(
    sendOffer(conversationId, { baseRevision: 7, acknowledgedIds }),
  ).rejects.toMatchObject({ status: 409 });
  await expect(
    sendOffer(conversationId, { baseRevision: 8, acknowledgedIds }),
  ).rejects.toMatchObject({ status: 422 });
  const buyer = context(input, "buyer-advocate");
  await readReviewMaterial.run({}, buyer);
  await recordReview.run({ findings: [] }, buyer);
  expect((await offerView(conversationId))?.issues.map((i) => i.path)).toEqual([
    "bidderReview",
  ]);
  const bidder = context(input, "bidder-advocate");
  await readReviewMaterial.run({}, bidder);
  await recordReview.run({ findings: [warning] }, bidder);
  await expect(
    sendOffer(conversationId, { baseRevision: 10, acknowledgedIds: [] }),
  ).resolves.toMatchObject({ status: "submitted" });
});
