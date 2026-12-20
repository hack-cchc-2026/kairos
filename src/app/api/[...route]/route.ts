import { api } from "@/server/api";

export const runtime = "nodejs";
export function GET(request: Request) {
  return api.fetch(request);
}
export { GET as POST, GET as PUT };
