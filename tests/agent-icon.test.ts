import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { AgentIcon } from "../src/app/chat/agent-icon";

const images = (markup: string) =>
  Array.from(markup.matchAll(/<img ([^>]*)>/g), ([, tag]) =>
    Object.fromEntries(
      Array.from(tag.matchAll(/([\w-]+)="([^"]*)"/g), ([, name, value]) => [
        name,
        value,
      ]),
    ),
  );

const icon = (agent: "KAI" | "Bob", size: number) =>
  renderToStaticMarkup(createElement(AgentIcon, { agent, size }));

it("shows KAI's wordmark in light and dark themes, named KAI and sized by width", () => {
  expect(images(icon("KAI", 252))).toEqual([
    expect.objectContaining({
      src: "/agents/kai.png",
      alt: "KAI",
      width: "252",
      height: "143",
    }),
    expect.objectContaining({
      src: "/agents/kai-white.png",
      alt: "KAI",
      width: "252",
      height: "143",
    }),
  ]);
  expect(images(icon("KAI", 26))).toEqual([
    expect.objectContaining({ width: "26", height: "15" }),
    expect.objectContaining({ width: "26", height: "15" }),
  ]);
});

it("keeps Bob's square picture beside its written name", () => {
  expect(images(icon("Bob", 29))).toEqual([
    expect.objectContaining({
      src: "/agents/bob.png",
      alt: "",
      width: "29",
      height: "29",
    }),
  ]);
});
