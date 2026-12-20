import { expect, it, vi } from "vitest";
import { needsEvaluation } from "../src/app/chat/parts";
import { scrollToPlace } from "../src/app/chat/shell";
import { offer, thread, sendable } from "./workspace-fixture";

it("starts Bob only on a new offer with no messages or viability reports", () => {
  const empty = thread({ messages: [], tender: null });
  expect(needsEvaluation(null, empty)).toBe(false);
  expect(needsEvaluation(offer({}), empty)).toBe(true);
  expect(needsEvaluation(offer({}), thread())).toBe(false);
  const { legalViability, technicalViability, economicViability } = sendable();
  for (const data of [
    { legalViability },
    { technicalViability },
    { economicViability },
  ])
    expect(needsEvaluation(offer(data), empty)).toBe(false);
});

it("opens a section at its exact anchor or its parent editor area", () => {
  const scrollIntoView = vi.fn();
  const find = vi.fn((id: string) =>
    id === "offer/technical" ? { scrollIntoView } : null,
  );
  scrollToPlace({ document: "offer" }, find);
  expect(find).not.toHaveBeenCalled();
  scrollToPlace({ document: "offer", section: "technical.t1" }, find);
  expect(find.mock.calls).toEqual([
    ["offer/technical.t1"],
    ["offer/technical"],
  ]);
  expect(scrollIntoView).toHaveBeenCalledWith({ block: "start" });
  find.mockClear();
  scrollToPlace({ document: "offer", section: "technical" }, find);
  expect(find).toHaveBeenCalledTimes(1);
});
