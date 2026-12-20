import { connection } from "next/server";
import { signUpOpen } from "@/server/sign-up";
import { LoginForm } from "./login-form";

export default async function Login() {
  // Read the deployment's origin at request time, not at build time.
  await connection();
  return (
    <main className="grid min-h-[calc(100dvh-55px)] place-items-center px-6">
      <LoginForm signUp={signUpOpen(process.env.BETTER_AUTH_URL)} />
    </main>
  );
}
