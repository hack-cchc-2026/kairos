import { expect, it } from "vitest";
import { getURLFromRedirectError } from "next/dist/client/components/redirect";
import { isRedirectError } from "next/dist/client/components/redirect-error";
import VozPage from "../src/app/voz/page";

const destination = () => {
  try {
    VozPage();
  } catch (error) {
    if (isRedirectError(error)) return getURLFromRedirectError(error);
    throw error;
  }
  return null;
};

it("sends /voz to a new conversation, where the person starts the call", () => {
  expect(destination()).toBe("/chat?new=voice");
});
