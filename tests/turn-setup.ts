import { expect } from "vitest";
import { auth } from "../src/auth";
import { viewerOf, type Viewer } from "../src/server/access";
import { db } from "../src/server/db";
import { conversations } from "../src/server/schema";
import { start } from "../src/server/turn";
import type { Role } from "../src/shared/agents";

export async function session(role: Role) {
  const { headers, response } = await auth.api.signUpEmail({
    returnHeaders: true,
    body: {
      role,
      email: crypto.randomUUID() + "@example.invalid",
      name: "Test",
      password: crypto.randomUUID(),
    },
  });
  const cookie = headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");
  return { viewer: viewerOf(response.user), cookie };
}

export async function chat(viewer: Viewer) {
  const [row] = await db
    .insert(conversations)
    .values({ userId: viewer.userId })
    .returning();
  return row.id;
}

export async function completeTurn(req: Request, id: string, viewer: Viewer) {
  const jobs: Promise<void>[] = [];
  const response = await start(req, id, viewer, {
    after: (job) => {
      jobs.push(job());
    },
    publishTrace: async () => {},
  });
  const [events] = await Promise.all([response.text(), ...jobs]);
  expect(events).toContain("event: completed");
}
