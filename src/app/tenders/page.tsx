import { headers } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
import { auth } from "@/auth";
import { viewerOf } from "@/server/access";
import { readCompanyProfile } from "@/server/company-store";
import {
  listPublishedTenders,
  tenderFilter,
  type TenderFilter,
  type TenderSummary,
} from "@/server/offer-thread";
import { clp, type CompanyProfile } from "@/offers/company";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Empty, EmptyTitle } from "@/components/ui/empty";
import { shown } from "@/app/chat/offer-values";
import { Choose } from "./choose";
import { SectionHeader } from "../section-header";
import { profiles } from "@/profile";

const day = (instant: string | null) =>
  instant
    ? new Intl.DateTimeFormat("es-CL", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "America/Santiago",
      }).format(new Date(instant))
    : "Pendiente";

type Query = { [key: string]: string | string[] | undefined };

// Before the first search, start from the range the company declared in its Ficha.
function initialFilter(query: Query, company: CompanyProfile): TenderFilter {
  const asked = Object.fromEntries(
    Object.entries(query).filter(([, value]) => value),
  );
  const parsed = tenderFilter.safeParse(
    Object.keys(query).length ? asked : { ...company.amountRange },
  );
  return parsed.success ? parsed.data : {};
}

function TenderCard({ tender }: { tender: TenderSummary }) {
  return (
    <li className="grid gap-2 rounded-lg border p-4">
      <h2 className="font-medium">{shown(tender.name)}</h2>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="text-muted-foreground">ID</dt>
        <dd className="break-all">{tender.id}</dd>
        <dt className="text-muted-foreground">Comprador</dt>
        <dd>{tender.buyer}</dd>
        <dt className="text-muted-foreground">Región</dt>
        <dd>{tender.region}</dd>
        <dt className="text-muted-foreground">Presupuesto disponible</dt>
        <dd>
          {tender.available === null ? "Pendiente" : clp(tender.available)}
        </dd>
        <dt className="text-muted-foreground">Cierre</dt>
        <dd>{day(tender.closing)}</dd>
        <dt className="text-muted-foreground">Tipo</dt>
        <dd>{tender.procedure}</dd>
      </dl>
      <div>
        {tender.offer ? (
          <Button asChild variant="outline">
            <Link href={"/chat?id=" + tender.offer.conversationId}>
              Abrir oferta
            </Link>
          </Button>
        ) : (
          <Choose tenderId={tender.id} />
        )}
      </div>
    </li>
  );
}

export default async function Tenders({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const current = await auth.api.getSession({ headers: await headers() });
  if (!current) redirect("/login");
  const viewer = viewerOf(current.user);
  if (viewer.agent !== "bob") redirect("/chat");
  const company = await readCompanyProfile(viewer.userId);
  const filter = initialFilter(await searchParams, company);
  const tenders = await listPublishedTenders(viewer.userId, filter);
  return (
    <div className="shell">
      <SectionHeader agent={profiles.bob.name} />
      <main className="mx-auto flex max-w-3xl flex-col gap-4 p-4">
        <h1 className="font-semibold">Licitaciones publicadas</h1>
        <form method="get" className="grid gap-3">
          <FieldGroup className="grid gap-3 sm:grid-cols-3">
            <Field>
              <FieldLabel htmlFor="min">Monto mínimo (CLP)</FieldLabel>
              <Input
                id="min"
                name="min"
                type="number"
                min={0}
                defaultValue={filter.min}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="max">Monto máximo (CLP)</FieldLabel>
              <Input
                id="max"
                name="max"
                type="number"
                min={0}
                defaultValue={filter.max}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="region">Región</FieldLabel>
              <Input
                id="region"
                name="region"
                list="regions"
                defaultValue={filter.region}
              />
              <datalist id="regions">
                {company.regions?.map((region) => (
                  <option key={region} value={region} />
                ))}
              </datalist>
            </Field>
          </FieldGroup>
          <div>
            <Button type="submit" variant="outline">
              Filtrar
            </Button>
          </div>
        </form>
        {tenders.length === 0 && (
          <Empty>
            <EmptyTitle>
              No hay licitaciones publicadas con ese filtro.
            </EmptyTitle>
          </Empty>
        )}
        <ul className="grid gap-3">
          {tenders.map((tender) => (
            <TenderCard key={tender.id} tender={tender} />
          ))}
        </ul>
      </main>
    </div>
  );
}
