const loopback = new Set(["localhost", "127.0.0.1", "[::1]"]);

// Registration stays open only for a local demo, smoke or E2E run. Any other
// origin, a missing one included, closes it (ADR 0090).
export function signUpOpen(baseURL: string | undefined) {
  return (
    baseURL !== undefined &&
    URL.canParse(baseURL) &&
    loopback.has(new URL(baseURL).hostname)
  );
}
