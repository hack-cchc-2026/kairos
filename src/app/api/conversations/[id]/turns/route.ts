import { access, authorize } from "@/server/access";
import { start } from "@/server/turn";
export function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return access(req, async (userId) =>
    start(req, await authorize(userId, (await params).id), userId),
  );
}
