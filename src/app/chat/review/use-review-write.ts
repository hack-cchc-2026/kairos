"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

export type ReviewWrite = () => Promise<Response>;
export type InlineReview = (write: ReviewWrite, result: string) => void;
export type InlineDocumentReview = {
  save: InlineReview;
  disabled: boolean;
  change: () => void;
};

export async function saveFailure(request: () => Promise<void>) {
  try {
    await request();
    return "";
  } catch (cause: unknown) {
    return cause instanceof Error ? cause.message : "No se pudo guardar.";
  }
}

export function useReviewWrite(inline?: InlineReview) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  function save(write: ReviewWrite, result: string) {
    if (inline) {
      inline(write, result);
      return;
    }
    setError("");
    start(async () => {
      setError(
        await saveFailure(async () => {
          await write();
          router.refresh();
        }),
      );
    });
  }
  return { error, busy, save };
}
