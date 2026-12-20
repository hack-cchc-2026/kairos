"use client";

import dynamic from "next/dynamic";
import { catchError } from "next/error";
import type { ComponentProps } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

const LoadGuard = catchError<Record<never, never>>(() => (
  <Alert variant="destructive">
    <AlertTitle>No se pudo cargar Univer Docs.</AlertTitle>
    <AlertDescription>
      El texto no cambió. Revisa tu conexión y recarga la página para editarlo.
    </AlertDescription>
  </Alert>
));

const opening = () => <p role="status">Abriendo Univer Docs…</p>;

const LazyDocument = dynamic(() => import("./univer-document"), {
  ssr: false,
  loading: opening,
});

const LazyClause = dynamic(() => import("./univer-clause"), {
  ssr: false,
  loading: opening,
});

export function UniverDocument(props: ComponentProps<typeof LazyDocument>) {
  return (
    <LoadGuard>
      <LazyDocument {...props} />
    </LoadGuard>
  );
}

export function UniverClause(props: ComponentProps<typeof LazyClause>) {
  return (
    <LoadGuard>
      <LazyClause {...props} />
    </LoadGuard>
  );
}
