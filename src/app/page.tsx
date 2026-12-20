import { LandingStory } from "./landing/landing-story";
import { auth } from "@/auth";
import { headers } from "next/headers";
import { PublicHeader } from "./public-header";
import { HeroSignIn } from "./hero-sign-in";
import { signUpOpen } from "@/server/sign-up";
export default async function Home() {
  const session = await auth.api.getSession({ headers: await headers() });
  return (
    <main className="min-h-dvh">
      <PublicHeader signedIn={session !== null} />
      <LandingStory />
      {session === null && (
        <HeroSignIn signUp={signUpOpen(process.env.BETTER_AUTH_URL)} />
      )}
    </main>
  );
}
