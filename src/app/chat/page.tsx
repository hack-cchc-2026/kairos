import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { authorize } from "@/server/access";
import { readThread } from "@/server/store";
import { profile } from "@/profile";
import { Workspace } from "./workspace";
export default async function Chat({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}) {
  const current = await auth.api.getSession({ headers: await headers() });
  if (!current) redirect("/login");
  const { id } = await searchParams;
  const valid = id
    ? await authorize(current.user.id, id).catch(() => null)
    : null;
  const initial = valid ? await readThread(valid) : null;
  const { maxMessageChars, maxFiles, maxFileMiB } = profile.limits;
  return (
    <Workspace
      limits={{ maxMessageChars, maxFiles, maxFileMiB }}
      key={valid}
      initial={initial}
      id={valid}
      demo={process.env.AGENT_MODE === "demo"}
    />
  );
}
