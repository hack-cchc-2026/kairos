import { ZodError } from "zod";
import { Problem } from "@/server/files";
import { authorize, type Viewer } from "@/server/access";
import { readThread } from "@/server/store";
import { listPublishedTenders, offerView } from "@/server/offer-thread";
import { technicalView } from "@/server/technical-store";
import { listWorkspaces } from "@/server/workspace-list";
import { Rejected } from "@/tenders/rules";
import { unanswered, type ChatMode } from "./home-view";
import { reviewable, type Parts } from "./parts";

// The technical review as GET /conversations/:id/technical gives it: to the
// buyer who owns the conversation, while the Licitación can still change.
async function technicalOf(ownerId: string, id: string) {
  try {
    return await technicalView({ id, ownerId });
  } catch (error) {
    if (error instanceof Rejected) return null;
    throw error;
  }
}

// What the API gives the owner of a conversation: the thread, the Oferta to a
// supplier and the technical review to a buyer.
async function partsOf(viewer: Viewer, id: string): Promise<Parts> {
  const thread = await readThread(id);
  const supplier = viewer.agent === "bob";
  return {
    thread,
    offer: supplier ? await offerView(id) : null,
    technical:
      !supplier && reviewable(thread.tender)
        ? await technicalOf(viewer.userId, id)
        : null,
  };
}

// A supplier's home also lists the published Licitaciones it has not answered.
const availableTo = async (viewer: Viewer) =>
  viewer.agent === "bob"
    ? unanswered(await listPublishedTenders(viewer.userId, {}))
    : null;

export async function readHome(viewer: Viewer) {
  const [listings, available] = await Promise.all([
    listWorkspaces(viewer),
    availableTo(viewer),
  ]);
  return { listings, available };
}

async function allowed(viewer: Viewer, id: string) {
  try {
    return await authorize(viewer.userId, id);
  } catch (error) {
    if (error instanceof ZodError) return null;
    if (error instanceof Problem && error.status === 404) return null;
    throw error;
  }
}

// The conversation the address opens: a new one, or one of the account's.
// An id the account cannot open leads back to the home.
export async function openWorkspace(
  viewer: Viewer,
  mode: Exclude<ChatMode, { kind: "home" }>,
) {
  if (mode.kind === "new") return { key: mode.key, id: null, initial: null };
  const id = await allowed(viewer, mode.id);
  if (!id) return null;
  return { key: id, id, initial: await partsOf(viewer, id) };
}
