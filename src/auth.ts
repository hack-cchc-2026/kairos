import * as schema from "./server/auth-schema";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { z } from "zod";
import { db } from "./server/db";
import { signUpOpen } from "./server/sign-up";
import { roles } from "./shared/agents";
export const auth = betterAuth({
  // A sign-up writes its user and credential together, and so does the
  // operator's script (ADR 0090).
  database: drizzleAdapter(db, { provider: "pg", schema, transaction: true }),
  emailAndPassword: {
    enabled: true,
    disableSignUp: !signUpOpen(process.env.BETTER_AUTH_URL),
  },
  rateLimit: { enabled: true },
  user: {
    additionalFields: {
      role: {
        type: [...roles],
        required: true,
        input: true,
        validator: { input: z.enum(roles) },
      },
    },
  },
  databaseHooks: {
    user: {
      update: {
        // The role is chosen once at registration.
        async before(user) {
          if ("role" in user)
            throw new APIError("BAD_REQUEST", {
              message: "El rol de la cuenta no se puede cambiar.",
            });
        },
      },
    },
  },
});
