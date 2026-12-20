import { createAuthClient } from "better-auth/react";
import { inferAdditionalFields } from "better-auth/client/plugins";
import type { auth } from "@/auth";
export const client = createAuthClient({
  plugins: [inferAdditionalFields<typeof auth>()],
});
