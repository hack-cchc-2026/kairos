"use client";
import { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { api, checked } from "../chat/network";

const subscribe = () => () => {};

// The person's choice opens the Oferta. Bob never chooses a tender.
export function Choose({ tenderId }: { tenderId: string }) {
  const router = useRouter();
  // Enabled once hydrated, so an early click is not lost.
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function choose() {
    setBusy(true);
    setError("");
    try {
      const response = await checked(api.offers.$post({ json: { tenderId } }));
      const { conversationId } = await response.json();
      router.push("/chat?id=" + conversationId);
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  }
  return (
    <div className="grid gap-2">
      <Button disabled={busy || !hydrated} onClick={choose}>
        Preparar oferta
      </Button>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}
