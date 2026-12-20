import { expect, it } from "vitest";
import { recoverKaiResult } from "../src/app/chat/urgent-results";

it("matches the reply to an admitted card request and stops at the next user message", () => {
  const admitted = { kind: "requested" as const, messageId: "u1" };
  const user = {
    id: "u1",
    role: "user" as const,
    text: "",
    sources: [],
    createdAt: "",
  };
  const reply = { ...user, id: "a1", role: "assistant" as const };
  const other = { ...user, id: "u2" };

  expect(recoverKaiResult(admitted, [user], "running")).toEqual(admitted);
  expect(recoverKaiResult(admitted, [user, reply], "completed")).toEqual({
    kind: "kai",
    messageId: "a1",
  });
  expect(
    recoverKaiResult(admitted, [user, other, reply], "completed"),
  ).toMatchObject({
    kind: "error",
  });
});
