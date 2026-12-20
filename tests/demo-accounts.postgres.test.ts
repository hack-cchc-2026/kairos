import { inArray } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

// A hosted origin: registration must be closed before auth is built.
process.env.BETTER_AUTH_URL = "https://demo.example.com";

const { auth } = await import("../src/auth");
const { db } = await import("../src/server/db");
const { user } = await import("../src/server/auth-schema");
const { viewerOf } = await import("../src/server/access");
const { demoAccounts, provisionDemoAccounts } =
  await import("../src/server/demo-accounts");

const emails = demoAccounts.map((account) => account.email);
const context = await auth.$context;
const signIn = (email: string, password: string) =>
  auth.api.signInEmail({ body: { email, password } });
const stored = () =>
  db
    .select({ email: user.email, role: user.role })
    .from(user)
    .where(inArray(user.email, emails))
    .orderBy(user.email);

beforeAll(() =>
  expect(context.options.emailAndPassword?.disableSignUp).toBe(true),
);
beforeEach(() => db.delete(user).where(inArray(user.email, emails)));
afterAll(() => db.$client.end());

describe("the hosted demo's accounts", () => {
  it("refuses public registration", async () => {
    await expect(
      auth.api.signUpEmail({
        body: {
          name: "visitante",
          email: "visitante@demo.example.com",
          password: "una-clave-larga",
          role: "buyer",
        },
      }),
    ).rejects.toThrow("Email and password sign up is not enabled");
  });

  it("creates one buyer for KAI and one supplier for Bob, each with its own password", async () => {
    const accounts = await provisionDemoAccounts(context);

    expect(
      accounts.map(({ email, role, agent }) => ({ email, role, agent })),
    ).toEqual([
      { email: "kai@demo.example.com", role: "buyer", agent: "KAI" },
      { email: "bob@demo.example.com", role: "supplier", agent: "Bob" },
    ]);
    expect(new Set(accounts.map((account) => account.password)).size).toBe(2);
    for (const account of accounts) {
      expect(account.password.length).toBeGreaterThanOrEqual(32);
      const { user: signedIn } = await signIn(account.email, account.password);
      expect(viewerOf(signedIn).agent).toBe(
        account.role === "buyer" ? "kai" : "bob",
      );
    }
  });

  it("never resets a password on a second run", async () => {
    const [kai] = await provisionDemoAccounts(context);

    await expect(provisionDemoAccounts(context)).rejects.toThrow(
      "Ya existe kai@demo.example.com",
    );
    await expect(signIn(kai.email, kai.password)).resolves.toBeTruthy();
    expect(await stored()).toHaveLength(2);
  });

  it("writes nothing and grants no role when one address already exists", async () => {
    await context.internalAdapter.createUser(
      {
        email: "bob@demo.example.com",
        name: "bob",
        role: "buyer",
        emailVerified: false,
      },
      { method: "email-password" },
    );

    await expect(provisionDemoAccounts(context)).rejects.toThrow(
      "Ya existe bob@demo.example.com",
    );
    expect(await stored()).toEqual([
      { email: "bob@demo.example.com", role: "buyer" },
    ]);
  });

  it("rolls back the first account when the second cannot be written", async () => {
    // A concurrent run inserts the supplier after the existence check.
    const createUser = context.internalAdapter.createUser;
    context.internalAdapter.createUser = async (data, source) => {
      if (data.email === "bob@demo.example.com")
        throw new Error("duplicate key value violates unique constraint");
      return createUser(data, source);
    };

    try {
      await expect(provisionDemoAccounts(context)).rejects.toThrow(
        "duplicate key",
      );
    } finally {
      context.internalAdapter.createUser = createUser;
    }
    expect(await stored()).toEqual([]);
  });
});
