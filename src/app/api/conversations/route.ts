import { access } from "@/server/access";
import { db } from "@/server/db";
import { conversations } from "@/server/schema";
import { desc, eq } from "drizzle-orm";
export function GET(req: Request) {
  return access(req, async (userId) =>
    Response.json(
      await db
        .select({ id: conversations.id, title: conversations.title })
        .from(conversations)
        .where(eq(conversations.userId, userId))
        .orderBy(desc(conversations.updatedAt)),
    ),
  );
}
export function POST(req: Request) {
  return access(req, async (userId) => {
    const [row] = await db
      .insert(conversations)
      .values({ userId })
      .returning({ id: conversations.id });
    return Response.json(row, { status: 201 });
  });
}
