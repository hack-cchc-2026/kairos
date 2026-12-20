import { PublicBrand } from "./public-brand";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export function PublicHeader({ signedIn }: { signedIn: boolean }) {
  return (
    <header className="absolute inset-x-0 top-0 z-10 h-14 bg-background/80 backdrop-blur-sm">
      <div className="mx-auto flex h-full max-w-5xl items-center justify-between gap-2 px-4 min-[360px]:px-6">
        <PublicBrand />
        {signedIn && (
          <Button asChild className="min-h-11 px-3 sm:px-4">
            <Link href="/chat">Abrir agente</Link>
          </Button>
        )}
      </div>
    </header>
  );
}
