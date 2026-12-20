import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { farDown, ownerCut, type Pose } from "../src/app/landing/cast";
import { LandingStory } from "../src/app/landing/landing-story";
import { pixelPaths } from "../src/app/landing/pixels";
import { advance } from "../src/app/landing/player";
import { beats } from "../src/app/landing/timeline";

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();

const element = (markup: string, tag: string) =>
  text(markup.match(new RegExp(`<${tag}[^>]*>(.*?)</${tag}>`, "s"))?.[1] ?? "");

describe("the landing story", () => {
  const markup = renderToStaticMarkup(createElement(LandingStory));

  it("states the heading and the promise in their exact words", () => {
    expect(element(markup, "h1")).toBe(
      "La productividad de la construcción comienza antes de poner la primera piedra.",
    );
    expect(text(markup)).toContain(
      "Inteligencia artificial que trabaja para quienes construyen y que impacta a todo el país.",
    );
  });

  it("names both audiences and leaves the brand in the header", () => {
    expect(text(markup)).toContain("Mandantes");
    expect(text(markup)).toContain("Proveedores");
    expect(markup).not.toMatch(/Bob by|Kairos/i);
  });

  it("starts playing with a control to pause it", () => {
    expect(markup).toContain('data-playback="playing"');
    expect(markup).toMatch(/<button[^>]*aria-label="Pausar animación"/);
  });

  it("keeps the artwork out of the accessibility tree", () => {
    expect(
      markup
        .match(/<svg[^>]*>/g)
        ?.every((svg) => svg.includes('aria-hidden="true"')),
    ).toBe(true);
  });
});

describe("the story's playback", () => {
  const playing = { run: 0, status: "playing" } as const;

  it("pauses and resumes the same run", () => {
    const paused = advance(playing, "press");
    expect(paused).toEqual({ run: 0, status: "paused" });
    expect(advance(paused, "press")).toEqual(playing);
  });

  it("rests on the last frame when the story finishes", () => {
    expect(advance(playing, "finish")).toEqual({ run: 0, status: "ended" });
  });

  it("replays from the start after the end", () => {
    const ended = advance(playing, "finish");
    expect(advance(ended, "press")).toEqual({ run: 1, status: "playing" });
  });
});

describe("the story's script", () => {
  it("swaps the heading for the promise while the crane builds", () => {
    expect(beats.build).toBeLessThan(beats.promise);
    expect(beats.promise).toBeLessThan(beats.built);
  });

  it("finishes after the ribbon cut", () => {
    expect(beats.cut).toBeLessThan(beats.end);
  });
});

describe("the client at the ribbon", () => {
  function shoulder({ art, x, y }: Pose) {
    const cells: string[] = [];
    art.forEach((row, dy) => {
      if (y + dy > farDown.y + 1) return;
      Array.from(row).forEach((ink, dx) => {
        if (ink !== ".") cells.push(`${x + dx},${y + dy}`);
      });
    });
    return cells.sort();
  }

  it("cuts with an arm that hangs from the same shoulder as her resting arm", () => {
    expect(shoulder(ownerCut)).toEqual(shoulder(farDown));
  });
});

describe("pixel art", () => {
  const palette = new Map([
    ["a", "#111111"],
    ["b", "#222222"],
  ]);

  it("draws each run of one ink as a single crisp rectangle", () => {
    expect(pixelPaths(["ab.", ".bb"], palette)).toEqual([
      { fill: "#111111", d: "M0 0h1v1h-1z" },
      { fill: "#222222", d: "M1 0h1v1h-1zM1 1h2v1h-2z" },
    ]);
  });

  it("refuses ragged rows and unknown inks", () => {
    expect(() => pixelPaths(["ab", "a"], palette)).toThrow(Error);
    expect(() => pixelPaths(["az"], palette)).toThrow(Error);
  });
});
