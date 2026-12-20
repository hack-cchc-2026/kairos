// Agent schemas share names with roles (the compose role is bob). The default search_path,
// "$user", public, would resolve and create unqualified names in schema bob, so every
// connection pins public: public tables stay unqualified and agent tables name their schema.
export const searchPath = "-c search_path=public";

// drizzle-kit takes only a URL, and pg reads the options parameter from it.
export function pinSearchPath(databaseUrl: string) {
  const url = new URL(databaseUrl);

  url.searchParams.set("options", searchPath);

  return url.toString();
}
