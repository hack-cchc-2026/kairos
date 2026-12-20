# Identity and access

_Accepted 2026-12-18 for the standalone scaffold._

Better Auth owns credentials, sessions and account tables in PostgreSQL. A conversation belongs to the user, so changing devices or signing out preserves ownership. Private application endpoints derive the viewer from the server session. The public entry page remains independent of the profile.
