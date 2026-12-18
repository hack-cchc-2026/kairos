import { auth } from "@/auth";
import { headers } from "next/headers";
import Link from "next/link";
import { Button } from "@/components/ui/button";
export default async function Home() {
  const session = await auth.api.getSession({ headers: await headers() });
  return (
    <main className="min-h-dvh p-6">
      <header className="mx-auto flex max-w-5xl items-center justify-between">
        <span>bob-agent</span>
        <Button asChild>
          <Link href={session ? "/chat" : "/login"}>
            {session ? "Abrir agente" : "Iniciar sesión"}
          </Link>
        </Button>
      </header>
    </main>
  );
}
