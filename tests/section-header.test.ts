import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { SectionHeader } from "../src/app/section-header";

it.each(["KAI", "Bob"] as const)(
  "gives %s a way back to the list before the header controls",
  (agent) => {
    const header = renderToStaticMarkup(
      createElement(SectionHeader, { agent }),
    );
    expect(header).toContain('href="/chat"');
    expect(header).toContain("Mis licitaciones");
    expect(header.indexOf("Mis licitaciones")).toBeLessThan(
      header.indexOf("Modo oscuro"),
    );
    expect(header).toContain(agent);
  },
);
