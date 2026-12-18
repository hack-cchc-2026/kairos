import { access, authorize } from "@/server/access";
import { saveRevision } from "@/server/store";
import { edit } from "@/shared/contracts";
export function POST(
  req: Request,
  { params }: { params: Promise<{ id: string; documentId: string }> },
) {
  return access(req, async (userId) => {
    const { id, documentId } = await params;
    await authorize(userId, id);
    const value = edit.parse(await req.json());
    return Response.json(
      await saveRevision(id, documentId, value.baseRevision, value),
      { status: 201 },
    );
  });
}
