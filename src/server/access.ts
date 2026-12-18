import { auth } from "@/auth";
import { Problem } from "./files";
import { z } from "zod";
import { NextResponse } from "next/server";
import { db } from "./db";
import { conversations } from "./schema";
import { and, eq } from "drizzle-orm";
export async function session(headers: Headers) {
  const data = await auth.api.getSession({ headers });
  if (!data) throw new Problem(401, "Iniciá sesión.");
  return data.user.id;
}
export async function access(
  req: Request,
  action: (userId: string) => Promise<Response>,
) {
  try {
    if (
      req.method === "POST" &&
      req.headers.get("origin") !== new URL(process.env.BETTER_AUTH_URL!).origin
    )
      throw new Problem(403, "Origen inválido.");
    return await action(await session(req.headers));
  } catch (error) {
    if (error instanceof Problem)
      return NextResponse.json(
        { message: error.message },
        { status: error.status },
      );
    if (error instanceof z.ZodError)
      return NextResponse.json(
        { message: "Revisá los datos." },
        { status: 400 },
      );
    return NextResponse.json(
      { message: "No se pudo completar la operación." },
      { status: 500 },
    );
  }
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
