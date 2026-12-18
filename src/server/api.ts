import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { edit, memorySettings } from "../shared/contracts";
import { authorize, session } from "./access";
import { db } from "./db";
import { Problem } from "./files";
import { preferences, savePreferences } from "./memory-store";
import { conversations } from "./schema";
import { readThread, saveRevision } from "./store";
import { start } from "./turn";

type Session = { Variables: { userId: string } };
const signedIn = createMiddleware<Session>(async (c, next) => {
  if (
    c.req.method === "POST" &&
    c.req.header("origin") !== new URL(process.env.BETTER_AUTH_URL!).origin
  )
    throw new Problem(403, "Origen inválido.");
  c.set("userId", await session(c.req.raw.headers));
  await next();
});

const owned = createMiddleware<Session, "/conversations/:id">(
  async (c, next) => {
    await authorize(c.var.userId, c.req.param("id"));
    await next();
  },
);

function jsonBody<T extends z.ZodObject>(schema: T) {
  return createMiddleware<
    Session,
    string,
    { in: { json: z.input<T> }; out: { json: z.output<T> } }
  >(async (c, next) => {
    const body = await c.req.json().catch(() => null);
    c.req.addValidatedData("json", schema.parse(body));
    await next();
  });
}

const router = new Hono().basePath("/api");
router.onError((error, c) => {
  if (error instanceof Problem)
    return Response.json({ message: error.message }, { status: error.status });
  if (error instanceof z.ZodError)
    return c.json({ message: "Revisá los datos." }, 400);
  return c.json({ message: "No se pudo completar la operación." }, 500);
});

export const api = router
  .get("/memory", signedIn, async (c) => {
    c.header("Cache-Control", "no-store");
    return c.json(await preferences(c.var.userId));
  })
  .post("/memory", signedIn, jsonBody(memorySettings), async (c) => {
    const value = c.req.valid("json");
    await savePreferences(c.var.userId, value);
    return c.json(value);
  })
  .get("/conversations", signedIn, async (c) => {
    const rows = await db
      .select({ id: conversations.id, title: conversations.title })
      .from(conversations)
      .where(eq(conversations.userId, c.var.userId))
      .orderBy(desc(conversations.updatedAt));
    return c.json(rows);
  })
  .post("/conversations", signedIn, async (c) => {
    const [row] = await db
      .insert(conversations)
      .values({ userId: c.var.userId })
      .returning({ id: conversations.id });
    return c.json(row, 201);
  })
  .get("/conversations/:id", signedIn, owned, async (c) =>
    c.json(await readThread(c.req.param("id"))),
  )
  .post("/conversations/:id/turns", signedIn, owned, (c) =>
    start(c.req.raw, c.req.param("id"), c.var.userId),
  )
  .post(
    "/conversations/:id/artifacts/:documentId/revisions",
    signedIn,
    owned,
    jsonBody(edit),
    async (c) => {
      const { id, documentId } = c.req.param();
      const value = c.req.valid("json");
      return c.json(
        await saveRevision(id, documentId, value.baseRevision, value),
        201,
      );
    },
  );

const methodNotAllowed = () => new Response(null, { status: 405 });
router.post("/conversations/:id", methodNotAllowed);
router.get("/conversations/:id/turns", methodNotAllowed);
router.get(
  "/conversations/:id/artifacts/:documentId/revisions",
  methodNotAllowed,
);
