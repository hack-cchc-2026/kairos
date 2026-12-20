import { createHash } from "node:crypto";
import { auth } from "@/auth";
import { Problem } from "./files";
import { z } from "zod";
import { db } from "./db";
import { conversations } from "./schema";
import { and, eq } from "drizzle-orm";
import { agentByRole, roles, type AgentId } from "../shared/agents";

// The agent follows from the account role. No request can choose it.
export type Viewer = { userId: string; agent: AgentId };
export function viewerOf(user: { id: string; role: unknown }): Viewer {
  return {
    userId: user.id,
    agent: agentByRole[z.enum(roles).parse(user.role)],
  };
}
export async function session(headers: Headers) {
  const data = await auth.api.getSession({ headers });
  if (!data) throw new Problem(401, "Iniciá sesión.");
  return viewerOf(data.user);
}
// A stale tab can detect an account switch. Only the session grants access.
export function chatAccountKey(viewer: Viewer) {
  return createHash("sha256").update(viewer.userId).digest("hex");
}

export function checkChatAccount(viewer: Viewer, expected: string | undefined) {
  if (!z.literal(chatAccountKey(viewer)).safeParse(expected).success)
    throw new Problem(409, "La cuenta cambió. Vuelve a abrir el chat.");
}

export async function authorize(userId: string, id: string) {
  const [row] = await db
    .select({ id: conversations.id })
    .from(conversations)
    .where(
      and(
        eq(conversations.id, z.uuid().parse(id)),
        eq(conversations.userId, userId),
      ),
    );
  if (!row) throw new Problem(404, "Conversación no disponible.");
  return id;
}
