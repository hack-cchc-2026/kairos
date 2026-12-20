import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { AppHeader } from "./app-header";
import type { Agent } from "./chat/sides";

export function SectionHeader({ agent }: { agent: Agent }) {
  return (
    <AppHeader
      start={
        <>
          <Button asChild variant="ghost" className="max-sm:min-h-11">
            <Link href="/chat">
              <ArrowLeftIcon aria-hidden />
              Mis licitaciones
            </Link>
          </Button>
          <b>{agent}</b>
        </>
      }
    />
  );
}
