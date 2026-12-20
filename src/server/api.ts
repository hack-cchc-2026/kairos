import { downloadOriginal, viewOriginal } from "./originals";
import { quantityEdit } from "../tenders/quantities";
import { amountEdit, amountConsent, publication } from "../tenders/amount";
import {
  readConversationTender,
  confirmAmount,
  changeAmount,
  editReview,
  changeQuantity,
  publishTender,
} from "./tender-store";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { createMiddleware } from "hono/factory";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { edit, memorySettings } from "../shared/contracts";
import { authorize, checkChatAccount, session, type Viewer } from "./access";
import { db } from "./db";
import { Problem } from "./files";
import { preferences, savePreferences } from "./memory-store";
import { conversations } from "./schema";
import { claimReply, readThread, saveRevision } from "./store";
import { listReferenceTenders } from "./reference-store";
import { offerView, openOffer, sendOffer, writeOffer } from "./offer-thread";
import { offerEdit, offerSend } from "../offers/schema";
import { publicTenderSchema } from "../tenders/schema";
import { basesToWord } from "../tenders/word";
import { Rejected } from "../tenders/rules";
import { reviewEdit } from "../tenders/repurchase";
import { proposal, technicalEdit } from "../tenders/technical-review";
import {
  fillClause,
  saveRubric,
  saveTieBreak,
  decideProposal,
  saveTechnical,
  technicalView,
} from "./technical-store";
import { rubricEdit } from "../tenders/prepare-bases";
import { tieBreakEdit } from "../tenders/tie-break";
import { proposalDecision } from "../tenders/proposals";
import { requestLogs } from "./logs";
import { start } from "./turn";
import { replyFormat, voiceReply, voiceToken } from "./voice";
import { spokenReply } from "../shared/voice";
import { maxCopyBytes, workingCopyWrite } from "../shared/working-copy";
import { readWorkingCopy, writeWorkingCopy } from "./working-copy-store";

type Session = { Variables: { viewer: Viewer } };
const reads = new Set(["GET", "HEAD"]);
// Every write must come from the app's own origin (ADR 0007).
const signedIn = createMiddleware<Session>(async (c, next) => {
  if (
    !reads.has(c.req.method) &&
    c.req.header("origin") !== new URL(process.env.BETTER_AUTH_URL!).origin
  )
    throw new Problem(403, "Origen inválido.");
  c.set("viewer", await session(c.req.raw.headers));
  await next();
});

const owned = createMiddleware<Session, "/conversations/:id">(
  async (c, next) => {
    await authorize(c.var.viewer.userId, c.req.param("id"));
    await next();
  },
);

// Only a supplier account, which works with Bob, prepares an Oferta.
const supplier = createMiddleware<Session>(async (c, next) => {
  if (c.var.viewer.agent !== "bob")
    throw new Problem(403, "Solo una cuenta de proveedor prepara ofertas.");
  await next();
});

const buyer = createMiddleware<Session>(async (c, next) => {
  if (c.var.viewer.agent !== "kai")
    throw new Problem(403, "Solo el Comprador puede revisar la Licitación.");
  await next();
});
async function tenderOf(viewer: Viewer, id: string) {
  const tender = await readConversationTender({ id, ownerId: viewer.userId });
  if (!tender) throw new Problem(404, "Licitación inexistente.");
  return tender.id;
}

function jsonBody<T extends z.ZodType<object>>(schema: T) {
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

const copyBody = bodyLimit({
  maxSize: maxCopyBytes,
  onError: () => {
    throw new Problem(413, "La copia es demasiado larga.");
  },
});

const technicalBuyer = createMiddleware<Session>(async (c, next) => {
  if (c.var.viewer.agent !== "kai")
    throw new Problem(
      403,
      "Solo el Comprador puede revisar las Bases técnicas.",
    );
  await next();
});

const elevenLabsKey = () => process.env.ELEVENLABS_API_KEY;
const token = voiceToken({
  apiKey: elevenLabsKey,
  fetch,
  timeoutMs: 10_000,
  realtimeAgents: () => ({
    bob: process.env.ELEVENLABS_REALTIME_AGENT_ID,
    kai: process.env.ELEVENLABS_KAI_REALTIME_AGENT_ID,
  }),
});
const reply = voiceReply({
  apiKey: elevenLabsKey,
  fetch,
  claim: claimReply,
  timeoutMs: 30_000,
});

const wordParts = publicTenderSchema.pick({
  general: true,
  bases: true,
  annexes: true,
});

const router = new Hono().basePath("/api");
router.use(requestLogs());
router.onError((error, c) => {
  if (error instanceof Rejected && error.issues.length > 0)
    return Response.json(
      { message: error.message, issues: error.issues },
      { status: error.status },
    );
  if (error instanceof Problem)
    return Response.json(
      { message: error.message, code: error.code },
      { status: error.status },
    );
  if (error instanceof z.ZodError)
    return c.json({ message: "Revisá los datos." }, 400);
  return c.json({ message: "No se pudo completar la operación." }, 500);
});

export const api = router
  .post("/voice/token", signedIn, async (c) => {
    const conversation = c.req.header("x-voice-conversation");
    if (conversation !== undefined)
      await authorize(c.var.viewer.userId, conversation);
    checkChatAccount(c.var.viewer, c.req.header("x-chat-account"));
    return token(
      c.var.viewer,
      c.req.header("x-voice-agent"),
      c.req.header("x-voice-mode"),
    );
  })
  .get("/conversations/:id/originals/:attachmentId", signedIn, owned, (c) =>
    downloadOriginal(
      c.req.param("id"),
      c.req.param("attachmentId"),
      c.req.raw.signal,
    ),
  )
  .get(
    "/conversations/:id/originals/:attachmentId/view",
    signedIn,
    owned,
    (c) =>
      viewOriginal(
        c.req.param("id"),
        c.req.param("attachmentId"),
        c.req.raw.signal,
      ),
  )
  .get("/memory", signedIn, async (c) => {
    c.header("Cache-Control", "no-store");
    return c.json(await preferences(c.var.viewer.userId));
  })
  .post("/memory", signedIn, jsonBody(memorySettings), async (c) => {
    const value = c.req.valid("json");
    await savePreferences(c.var.viewer.userId, value);
    return c.json(value);
  })
  .get("/conversations", signedIn, async (c) => {
    const rows = await db
      .select({ id: conversations.id, title: conversations.title })
      .from(conversations)
      .where(eq(conversations.userId, c.var.viewer.userId))
      .orderBy(desc(conversations.updatedAt));
    return c.json(rows);
  })
  .get("/reference-tenders", signedIn, buyer, async (c) => {
    c.header("Cache-Control", "no-store");
    return c.json(await listReferenceTenders(c.var.viewer.userId));
  })
  .post("/conversations", signedIn, async (c) => {
    const expected = c.req.header("x-chat-account");
    if (expected !== undefined) checkChatAccount(c.var.viewer, expected);
    const [row] = await db
      .insert(conversations)
      .values({ userId: c.var.viewer.userId })
      .returning({ id: conversations.id });
    return c.json(row, 201);
  })
  .get(
    "/conversations/:id/technical",
    signedIn,
    technicalBuyer,
    owned,
    async (c) => {
      c.header("Cache-Control", "no-store");
      return c.json(
        await technicalView({
          id: c.req.param("id"),
          ownerId: c.var.viewer.userId,
        }),
      );
    },
  )
  .put(
    "/conversations/:id/technical",
    signedIn,
    technicalBuyer,
    owned,
    jsonBody(technicalEdit),
    async (c) =>
      c.json(
        await saveTechnical(
          { id: c.req.param("id"), ownerId: c.var.viewer.userId },
          c.req.valid("json"),
        ),
      ),
  )
  .post(
    "/offers",
    signedIn,
    supplier,
    jsonBody(z.strictObject({ tenderId: z.uuid() })),
    async (c) => {
      const { conversationId } = await openOffer({
        tenderId: c.req.valid("json").tenderId,
        ownerId: c.var.viewer.userId,
      });
      return c.json({ conversationId }, 201);
    },
  )
  .get("/conversations/:id/bases.docx", signedIn, owned, buyer, async (c) => {
    const tender = await readConversationTender({
      id: c.req.param("id"),
      ownerId: c.var.viewer.userId,
    });
    const parts = wordParts.safeParse(tender?.data);
    if (!parts.success)
      throw new Problem(404, "Las bases aún no están disponibles.");
    const bytes = await basesToWord(parts.data);
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition": 'attachment; filename="bases-y-anexos.docx"',
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  })
  .get("/conversations/:id/offer", signedIn, owned, async (c) => {
    c.header("Cache-Control", "no-store");
    return c.json(await offerView(c.req.param("id")));
  })
  .put(
    "/conversations/:id/offer",
    signedIn,
    supplier,
    owned,
    jsonBody(offerEdit),
    async (c) =>
      c.json(await writeOffer(c.req.param("id"), c.req.valid("json"))),
  )
  .post(
    "/conversations/:id/offer/submit",
    signedIn,
    supplier,
    owned,
    jsonBody(offerSend),
    async (c) =>
      c.json(await sendOffer(c.req.param("id"), c.req.valid("json"))),
  )
  .get(
    "/conversations/:id/working-copies/:attachmentId",
    signedIn,
    supplier,
    owned,
    async (c) => {
      c.header("Cache-Control", "no-store");
      return c.json(
        await readWorkingCopy({
          conversationId: c.req.param("id"),
          ownerId: c.var.viewer.userId,
          attachmentId: c.req.param("attachmentId"),
        }),
      );
    },
  )
  .put(
    "/conversations/:id/working-copies/:attachmentId",
    signedIn,
    supplier,
    owned,
    copyBody,
    jsonBody(workingCopyWrite),
    async (c) => {
      c.header("Cache-Control", "no-store");
      return c.json(
        await writeWorkingCopy(
          {
            conversationId: c.req.param("id"),
            ownerId: c.var.viewer.userId,
            attachmentId: c.req.param("attachmentId"),
          },
          c.req.valid("json"),
        ),
      );
    },
  )
  .put(
    "/conversations/:id/quantity",
    signedIn,
    buyer,
    owned,
    jsonBody(quantityEdit),
    async (c) => {
      await changeQuantity(
        { id: c.req.param("id"), ownerId: c.var.viewer.userId },
        c.req.valid("json"),
      );
      return c.json({ saved: true });
    },
  )
  .put(
    "/conversations/:id/proposal",
    signedIn,
    owned,
    async (c, next) => {
      if (c.var.viewer.agent !== "kai")
        throw new Problem(403, "Solo el Comprador puede decidir propuestas.");
      await next();
    },
    jsonBody(proposalDecision),
    async (c) =>
      c.json(
        await decideProposal(
          { id: c.req.param("id"), ownerId: c.var.viewer.userId },
          c.req.valid("json"),
        ),
      ),
  )
  .put(
    "/conversations/:id/tie-break",
    signedIn,
    owned,
    async (c, next) => {
      if (c.var.viewer.agent !== "kai")
        throw new Problem(403, "Solo el Comprador puede editar el desempate.");
      await next();
    },
    jsonBody(tieBreakEdit),
    async (c) =>
      c.json(
        await saveTieBreak(
          { id: c.req.param("id"), ownerId: c.var.viewer.userId },
          c.req.valid("json"),
        ),
      ),
  )
  .put(
    "/conversations/:id/rubric",
    signedIn,
    owned,
    async (c, next) => {
      if (c.var.viewer.agent !== "kai")
        throw new Problem(403, "Solo el Comprador puede editar la pauta.");
      await next();
    },
    jsonBody(rubricEdit),
    async (c) =>
      c.json(
        await saveRubric(
          { id: c.req.param("id"), ownerId: c.var.viewer.userId },
          c.req.valid("json"),
        ),
      ),
  )
  .put(
    "/conversations/:id/clause",
    signedIn,
    owned,
    async (c, next) => {
      if (c.var.viewer.agent !== "kai")
        throw new Problem(403, "Solo el Comprador puede editar las Bases.");
      await next();
    },
    jsonBody(proposal),
    async (c) =>
      c.json(
        await fillClause(
          { id: c.req.param("id"), ownerId: c.var.viewer.userId },
          c.req.valid("json"),
        ),
      ),
  )
  .put(
    "/conversations/:id/review",
    signedIn,
    owned,
    async (c, next) => {
      if (c.var.viewer.agent !== "kai")
        throw new Problem(403, "Solo el Comprador puede editar la Ficha.");
      await next();
    },
    jsonBody(reviewEdit),
    async (c) => {
      await editReview(
        { id: c.req.param("id"), ownerId: c.var.viewer.userId },
        c.req.valid("json"),
      );
      return c.json({ saved: true });
    },
  )
  .get("/conversations/:id", signedIn, owned, async (c) =>
    c.json(await readThread(c.req.param("id"))),
  )
  .put(
    "/conversations/:id/amount",
    signedIn,
    buyer,
    owned,
    jsonBody(amountEdit),
    async (c) => {
      const viewer = c.var.viewer;
      await changeAmount(
        viewer,
        await tenderOf(viewer, c.req.param("id")),
        c.req.valid("json"),
      );
      return c.json({ saved: true });
    },
  )
  .post(
    "/conversations/:id/amount/confirm",
    signedIn,
    buyer,
    owned,
    jsonBody(amountConsent),
    async (c) => {
      const viewer = c.var.viewer;
      await confirmAmount(
        viewer,
        await tenderOf(viewer, c.req.param("id")),
        c.req.valid("json"),
      );
      return c.json({ confirmed: true });
    },
  )
  .post(
    "/conversations/:id/publish",
    signedIn,
    buyer,
    owned,
    jsonBody(publication),
    async (c) => {
      const viewer = c.var.viewer;
      const id = await tenderOf(viewer, c.req.param("id"));
      await publishTender({
        id,
        ownerId: viewer.userId,
        actor: viewer.agent,
        version: c.req.valid("json").version,
      });
      return c.json({ published: true });
    },
  )
  .post("/conversations/:id/turns", signedIn, owned, (c) =>
    start(c.req.raw, c.req.param("id"), c.var.viewer),
  )
  .post(
    "/conversations/:id/voice",
    signedIn,
    owned,
    jsonBody(spokenReply),
    (c) =>
      reply(
        c.var.viewer,
        c.req.param("id"),
        c.req.valid("json").messageId,
        replyFormat(c.req.header("accept")),
      ),
  )
  .post(
    "/conversations/:id/artifacts/:documentId/revisions",
    signedIn,
    owned,
    jsonBody(edit),
    async (c) => {
      const { id, documentId } = c.req.param();
      const { baseRevision, ...value } = c.req.valid("json");
      return c.json(
        await saveRevision(id, documentId, baseRevision, value),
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
