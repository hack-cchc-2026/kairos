import "dotenv/config";
import { afterAll, afterEach, expect, it, vi } from "vitest";
import { profiles } from "../src/profile";
import { user } from "../src/server/auth-schema";
import { runTurn } from "../src/server/agent";
import { db } from "../src/server/db";
import { verifySources } from "../src/server/files";
import { conversations } from "../src/server/schema";
import { admit, complete, context } from "../src/server/store";
import { agentByRole, type Role } from "../src/shared/agents";
import {
  citation,
  type DocumentText,
  type Source,
} from "../src/shared/contracts";
import { answered, fakeModel } from "./fake-model";

afterAll(() => db.$client.end());
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const guarantee = "Garantía técnica de 24 meses.";
const firstPage = "Se instalan 12 luminarias.";
const followUp =
  "Según el documento, ¿cuántos meses dura la garantía técnica? Responde en una frase.";
const file = () => ({
  id: crypto.randomUUID(),
  name: "Ficha.pdf",
  pages: [firstPage, guarantee],
});

async function account(role: Role) {
  const ownerId = crypto.randomUUID();
  await db
    .insert(user)
    .values({
      id: ownerId,
      role,
      name: "Prueba",
      email: ownerId + "@example.invalid",
    });
  const [chat] = await db
    .insert(conversations)
    .values({ userId: ownerId })
    .returning();
  return { ownerId, conversationId: chat.id };
}

async function exchange(
  conversationId: string,
  files: DocumentText[],
  sources: Source[],
) {
  const turn = await admit(
    conversationId,
    {
      requestId: crypto.randomUUID(),
      inputHash: "qa",
      text: "Prepara la minuta.",
      model: "test",
      timeoutMs: 60000,
    },
    files,
  );
  if (turn.duplicate) throw new Error("duplicate");
  await complete(turn.message, {
    text: "Listo.",
    base: null,
    sources,
    usage: { input: 0, output: 0 },
    costUsd: 0,
  });
}

it.each(["buyer", "supplier"] as const)(
  "%s can cite a page after an intervening edit, without carrying unrelated sources into the answer",
  async (role) => {
    const chat = await account(role);
    const own = file();
    const other = file();
    const ref = { attachmentId: own.id, page: 2, quote: guarantee };
    const sources = [
      { ...ref, name: own.name },
      { ...ref, name: own.name, page: 1, quote: firstPage },
    ];
    await exchange(
      chat.conversationId,
      [own],
      [
        ...sources,
        { ...ref, name: own.name, page: 1 },
        { ...ref, name: other.name, attachmentId: other.id },
      ],
    );
    await exchange(chat.conversationId, [], []);
    const input = await context(chat.conversationId);
    const requests = fakeModel((request) => {
      if (!answered(request)) {
        const recent = citation
          .array()
          .safeParse(
            JSON.parse(request.messages.at(-1)?.content ?? "{}")
              .recentCitations,
          );
        const found = recent.data?.find((item) => item.quote === guarantee);
        if (found) return { call: "cite", args: found };
      }
      return { text: "La garantía técnica dura 24 meses." };
    });
    const result = await runTurn(
      { ...chat, ...input, text: followUp, artifact: null },
      profiles[agentByRole[role]],
      AbortSignal.timeout(10000),
      () => {},
      "live",
    );
    expect(result.refs).toEqual([ref]);
    expect(verifySources(result.refs, input.files)).toEqual([sources[0]]);
    expect(requests[0].system).toContain("recentCitations");
    expect(
      JSON.parse(requests[0].messages.at(-1)?.content ?? "{}").recentCitations,
    ).toEqual([ref, { ...ref, page: 1, quote: firstPage }]);
    expect(JSON.stringify(requests)).not.toContain(other.id);
  },
);

it("never adds a prior citation to an unrelated answer", async () => {
  const chat = await account("supplier");
  const own = file();
  await exchange(
    chat.conversationId,
    [own],
    [{ attachmentId: own.id, page: 2, name: own.name, quote: guarantee }],
  );
  const requests = fakeModel(() => ({ text: "De nada." }));
  const result = await runTurn(
    {
      ...chat,
      ...(await context(chat.conversationId)),
      text: "Gracias.",
      artifact: null,
    },
    profiles.bob,
    AbortSignal.timeout(10000),
    () => {},
    "live",
  );
  expect(result.refs).toEqual([]);
  expect(requests).toHaveLength(1);
});
