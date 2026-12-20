import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { chatAccountKey, viewerOf } from "@/server/access";
import { profiles } from "@/profile";
import { referenceTenders } from "@/tenders/reference-tenders";
import { Home } from "./home";
import { chatMode, type Address } from "./home-view";
import { readHome, openWorkspace } from "./read-workspace";
import { Workspace } from "./workspace";

// /chat lists the account's Licitaciones or Ofertas, even when it has none.
// /chat?new=… opens an empty conversation and /chat?id=… opens one.
export default async function Chat({
  searchParams,
}: {
  searchParams: Promise<Address>;
}) {
  const current = await auth.api.getSession({ headers: await headers() });
  if (!current) redirect("/login");
  const viewer = viewerOf(current.user);
  const profile = profiles[viewer.agent];
  const mode = chatMode(await searchParams);
  if (mode.kind === "home")
    return <Home agent={profile.name} {...await readHome(viewer)} />;
  const { key, id, initial } =
    (await openWorkspace(viewer, mode)) ?? redirect("/chat");
  const accountKey = chatAccountKey(viewer);
  // Only a buyer's new conversation starts from a tender already registered.
  const starter =
    mode.kind === "new" && viewer.agent === "kai"
      ? (referenceTenders.find(({ code }) => code === mode.from) ?? null)
      : null;
  const { maxMessageChars, maxFiles, maxFileMiB } = profile.limits;
  return (
    <Workspace
      agent={profile.name}
      limits={{ maxMessageChars, maxFiles, maxFileMiB }}
      key={accountKey + ":" + key}
      accountKey={accountKey}
      initial={initial}
      supplier={viewer.agent === "bob"}
      starter={starter}
      id={id}
    />
  );
}
