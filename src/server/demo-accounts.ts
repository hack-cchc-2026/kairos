import { randomBytes } from "node:crypto";
import { runWithTransaction } from "@better-auth/core/context";
import type { auth } from "../auth";
import { agentByRole, agents } from "../shared/agents";

// The hosted demo's only accounts (ADR 0090).
export const demoAccounts = [
  { email: "kai@demo.example.com", role: "buyer" },
  { email: "bob@demo.example.com", role: "supplier" },
] as const;

// Creates both accounts the way the sign-up route does, in one transaction.
// An existing address aborts the run: no password is reset and no role is
// given to an account that already exists.
export function provisionDemoAccounts(context: Awaited<typeof auth.$context>) {
  return runWithTransaction(context.adapter, async () => {
    for (const { email } of demoAccounts)
      if (await context.internalAdapter.findUserByEmail(email))
        throw new Error(
          "Ya existe " + email + ". No se cambió ninguna cuenta.",
        );

    const created = [];
    for (const { email, role } of demoAccounts) {
      const password = randomBytes(24).toString("base64url");
      const user = await context.internalAdapter.createUser(
        {
          email,
          name: email.slice(0, email.indexOf("@")),
          role,
          emailVerified: false,
        },
        { method: "email-password" },
      );
      await context.internalAdapter.linkAccount({
        userId: user.id,
        providerId: "credential",
        accountId: user.id,
        password: await context.password.hash(password),
      });
      created.push({
        email,
        role,
        agent: agents[agentByRole[role]].name,
        password,
      });
    }
    return created;
  });
}
