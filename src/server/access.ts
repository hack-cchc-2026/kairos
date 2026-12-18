import { auth } from "@/auth";
import { Problem } from "./files";
import { z } from "zod";
import { db } from "./db";
import { conversations } from "./schema";
import { and, eq } from "drizzle-orm";
export async function session(headers: Headers) {
  const data = await auth.api.getSession({ headers });
  if (!data) throw new Problem(401, "Iniciá sesión.");
  return data.user.id;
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
