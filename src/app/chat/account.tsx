"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  CirclePlusIcon,
  CircleUserRoundIcon,
  ListIcon,
  LogOutIcon,
  PanelLeftIcon,
  XIcon,
} from "lucide-react";
import { client } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { AgentIcon } from "./agent-icon";
import { MemoryDialog } from "./memory-dialog";
import { NewTenderDialog } from "./new-tender-dialog";
import { api, checked } from "./network";
import { sides, type Agent } from "./sides";

type Conversation = { id: string; title: string };

const pages = {
  KAI: {
    href: "/received",
    label: "Ofertas recibidas",
    start: "Nueva licitación",
  },
  Bob: { href: "/tenders", label: "Licitaciones", start: "Nuevo chat" },
} as const satisfies Record<
  Agent,
  { href: string; label: string; start: string }
>;

// The home opens this sheet directly. A project keeps the trigger below the tree.
export function Account({
  disabled,
  summary,
  supplier,
  inHeader = false,
}: {
  inHeader?: boolean;
  disabled: boolean;
  summary: string;
  supplier: boolean;
}) {
  const [items, setItems] = useState<Conversation[]>([]);
  async function list(open: boolean) {
    if (open) setItems(await (await checked(api.conversations.$get())).json());
  }
  return (
    <Sheet onOpenChange={list}>
      <SheetTrigger asChild>
        {inHeader ? (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Cuenta"
            title="Mostrar menú de cuenta"
            disabled={disabled}
          >
            <PanelLeftIcon aria-hidden />
          </Button>
        ) : (
          <Button
            disabled={disabled}
            variant="ghost"
            className="w-full justify-start max-sm:min-h-11"
            aria-label="Cuenta"
          >
            <CircleUserRoundIcon aria-hidden />
            Cuenta
          </Button>
        )}
      </SheetTrigger>
      <SheetContent
        side="left"
        showCloseButton={false}
        className="gap-0 data-[side=left]:w-[min(320px,90vw)]"
      >
        <AccountMenu
          inHeader={inHeader}
          agent={supplier ? "Bob" : "KAI"}
          summary={summary}
          items={items}
        />
      </SheetContent>
    </Sheet>
  );
}

export function AccountMenu({
  inHeader,
  agent,
  summary,
  items,
}: {
  inHeader: boolean;
  agent: Agent;
  summary: string;
  items: Conversation[];
}) {
  const router = useRouter();
  const page = pages[agent];
  async function out() {
    await client.signOut();
    router.replace("/");
    router.refresh();
  }
  return (
    <>
      <SidebarHeader className="flex-row items-center gap-3 pl-4">
        <AgentIcon agent={agent} size={36} />
        <div className="grid flex-1 leading-tight">
          <SheetTitle>Cuenta</SheetTitle>
          <span className="truncate text-xs text-muted-foreground">
            {sides[agent].role}
          </span>
        </div>
        <SheetDescription className="sr-only">
          Conversaciones, Memoria y sesión
        </SheetDescription>
        <SheetClose asChild>
          <Button
            variant="ghost"
            size="icon"
            className="max-sm:size-11"
            aria-label="Cerrar cuenta"
          >
            <XIcon />
          </Button>
        </SheetClose>
      </SidebarHeader>
      <nav className="flex min-h-0 flex-1 flex-col" aria-label="Cuenta">
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupContent className="flex flex-col gap-2">
              <SidebarMenu>
                <SidebarMenuItem>
                  {agent === "KAI" && inHeader ? (
                    <NewTenderDialog label={page.start} />
                  ) : (
                    <SidebarMenuButton
                      className="bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground active:bg-primary/90 active:text-primary-foreground"
                      onClick={() => router.push("/chat?new=" + Date.now())}
                    >
                      <CirclePlusIcon />
                      <span>{inHeader ? page.start : "Nuevo chat"}</span>
                    </SidebarMenuButton>
                  )}
                </SidebarMenuItem>
              </SidebarMenu>
              <SidebarMenu>
                <SidebarMenuItem>
                  <MemoryDialog summary={summary} />
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuButton asChild>
                    <a href={page.href}>
                      <ListIcon />
                      <span>{page.label}</span>
                    </a>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
          <Conversations items={items} />
        </SidebarContent>
        <SidebarFooter>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton onClick={out}>
                <LogOutIcon />
                <span>Salir</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
      </nav>
    </>
  );
}

function Conversations({ items }: { items: Conversation[] }) {
  return (
    <SidebarGroup className="min-h-0 flex-1">
      <SidebarGroupLabel asChild>
        <h2 id="saved">Conversaciones</h2>
      </SidebarGroupLabel>
      <SidebarGroupContent className="min-h-0 overflow-y-auto">
        <SidebarMenu aria-labelledby="saved">
          {items.map((item) => (
            <SidebarMenuItem key={item.id}>
              <SidebarMenuButton asChild className="focus-visible:ring-inset">
                <a href={"/chat?id=" + item.id}>
                  <span>{item.title}</span>
                </a>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}
