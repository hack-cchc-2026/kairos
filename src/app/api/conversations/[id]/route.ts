import { access, authorize } from "@/server/access";
import { readThread } from "@/server/store";
export function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return access(req, async (userId) =>
    Response.json(await readThread(await authorize(userId, (await params).id))),
  );
}
