import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { describe, expect, it, vi } from "vitest";
import { Workspace } from "../src/app/chat/workspace";
import type { Thread } from "../src/shared/contracts";
import { demoTender } from "../src/tenders/demo";
import { fichaOutline } from "../src/workspace/ficha";
import { bodyFromText } from "../src/shared/univer";

const router = {
  push: vi.fn(),
  back: vi.fn(),
  forward: vi.fn(),
  refresh: vi.fn(),
  replace: vi.fn(),
  prefetch: vi.fn(),
  bfcacheId: "test",
};
const limits = { maxMessageChars: 8000, maxFiles: 3, maxFileMiB: 20 };
const thread: Thread = {
  title: "Nueva conversación",
  summary: "",
  messages: [],
  files: [],
  artifact: null,
  status: null,
  tender: null,
};

function html(props: {
  agent: "KAI" | "Bob";
  initial: Thread | null;
  supplier: boolean;
}) {
  return renderToStaticMarkup(
    createElement(
      AppRouterContext.Provider,
      { value: router },
      createElement(Workspace, {
        accountKey: "test-account",
        ...props,
        limits,
        initial: props.initial && {
          thread: props.initial,
          offer: null,
          technical: null,
        },
        id: props.initial ? crypto.randomUUID() : null,
      }),
    ),
  );
}

describe("the workspace shell", () => {
  it("opens a new conversation alone, centred, with the composer ready", () => {
    const markup = html({
      agent: "KAI",
      initial: null,
      supplier: false,
    });
    expect(markup).toContain('data-chat-only="true"');
    expect(markup).toMatch(/<h1 class="short">KAI<\/h1>/);
    expect(markup).toContain('aria-label="Conversación con KAI"');
    expect(markup).not.toContain(">Conversación con KAI<");
    expect(markup).not.toContain("Comprador");
    expect(markup).not.toContain("¿En qué te puedo ayudar?");
    expect(markup).toContain('aria-label="Mensaje"');
    expect(markup).toContain('maxLength="8000"');
    expect(markup).toContain("PDF o TXT · hasta 3 de 20 MiB");
    expect(markup).not.toContain("Modo de prueba");
    expect(markup).not.toContain('role="tab"');
    expect(markup).not.toContain("Volver a abrir documento");
    expect(markup).not.toContain("Chat");
  });

  it("leads a new conversation back to the list and keeps its plan and account at the left", () => {
    for (const [agent, supplier, stage] of [
      ["KAI", false, "Bases técnicas"],
      ["Bob", true, "Oferta técnica"],
    ] as const) {
      const markup = html({ agent, initial: null, supplier });
      expect(markup).toMatch(
        /<a[^>]*href="\/chat"[^>]*aria-label="Volver a mis licitaciones"/,
      );
      expect(markup).toMatch(
        /<button[^>]*aria-label="Plan y documentos"[^>]*aria-expanded="true"/,
      );
      expect(markup).toContain('title="Ocultar menú"');
      const plan = /<aside class="plan"[^>]*>.*?<\/aside>/.exec(markup)?.[0];
      expect(plan).toContain("Plan de trabajo");
      expect(plan).toContain(stage);
      expect(plan).toContain("Documentos de la licitación<small>0</small>");
      expect(plan?.indexOf("Cuenta")).toBeGreaterThan(
        plan?.indexOf("Documentos de la licitación") ?? Infinity,
      );
      expect(plan).not.toContain("<footer");
      expect(/<header[^>]*>.*?<\/header>/.exec(markup)?.[0]).not.toContain(
        "Cuenta",
      );
    }
  });

  it("shows no demo notice to the supplier either", () => {
    const markup = html({
      agent: "Bob",
      initial: null,
      supplier: true,
    });
    expect(markup).not.toContain("Modo de prueba");
    expect(markup).toContain('aria-label="Conversación con Bob"');
    expect(markup).not.toContain(">Conversación con Bob<");
    expect(markup).not.toContain("Proveedor");
  });

  it("opens every document as a tab beside the conversation", () => {
    const markup = html({
      agent: "KAI",
      initial: {
        ...thread,
        tender: {
          status: "draft",
          data: demoTender,
          sources: {},
          pages: {},
          confirmed: [],
        },
        artifact: {
          documentId: crypto.randomUUID(),
          revision: 1,
          author: "assistant",
          createdAt: "2026-12-18T12:30:00.000Z",
          title: "Borrador",
          document: bodyFromText("Sala Norte"),
        },
      },
      supplier: false,
    });
    expect(markup).toContain('data-split="true"');
    expect(markup).toContain('role="tablist"');
    const tabs = [...markup.matchAll(/<button[^>]*role="tab"[^>]*>/g)].map(
      ([tag]) => [/aria-selected="(\w+)"/.exec(tag)?.[1], tag],
    );
    expect(tabs).toHaveLength(2);
    expect(tabs.map(([selected]) => selected)).toEqual(["true", "false"]);
    expect(markup).toMatch(/role="tab"[^>]*>.*?Ficha<\/button>/);
    expect(markup).toMatch(/role="tab"[^>]*>.*?Borrador<\/button>/);
    expect(markup).toContain('aria-label="Cerrar Ficha"');
    expect(markup).toContain('aria-label="Cerrar todos los documentos"');
    expect(markup).toContain('aria-label="Ampliar documento"');
    expect(markup).toContain('aria-label="Ocultar conversación"');
    expect(markup).toContain("Datos generales");
  });

  it("shows a turn still running after a reload as in progress, and locks the workspace (#93)", () => {
    const text = "Evalúa si me conviene participar en esta licitación.";
    const asked: Thread = {
      ...thread,
      messages: [
        {
          id: crypto.randomUUID(),
          role: "user",
          text,
          sources: [],
          createdAt: "2026-12-18T12:30:00.000Z",
        },
      ],
    };
    const running = html({
      agent: "KAI",
      initial: { ...asked, status: "running" },
      supplier: false,
    });
    expect(running).toMatch(/data-slot="trace"[^>]*role="status"/);
    expect(running).toMatch(
      /data-slot="trace-title"[^>]*>Progreso · Trabajando en tu solicitud</,
    );
    expect(running.match(/Trabajando en tu solicitud/g)).toHaveLength(2);
    expect(running.split(text)).toHaveLength(2);
    expect(running).not.toContain('href="/chat"');
    expect(running).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Cuenta"/);

    const completed = html({
      agent: "KAI",
      initial: { ...asked, status: "completed" },
      supplier: false,
    });
    expect(completed).not.toContain("Trabajando");
    expect(completed).toContain('href="/chat"');
  });

  it("anchors each section of the Ficha where the plan's steps land", () => {
    const tender = {
      status: "draft" as const,
      data: demoTender,
      sources: {},
      pages: {},
      confirmed: [],
    };
    const markup = html({
      agent: "KAI",
      initial: { ...thread, tender },
      supplier: false,
    });
    const sections = fichaOutline(tender);

    expect(sections.length).toBeGreaterThan(0);
    for (const { id } of sections) expect(markup).toContain(`id="ficha/${id}"`);
  });
});

it("only offers download and reprocessing for archived attachments", () => {
  const message = {
    id: "m",
    role: "user" as const,
    text: "Lee las bases",
    sources: [],
    createdAt: "2026-12-19T12:00:00Z",
  };
  const files = [
    {
      name: "histórico.txt",
      messageId: "m",
      conversationId: "thread",
      originalId: null,
    },
    {
      name: "bases.pdf",
      messageId: "m",
      conversationId: "thread",
      originalId: "file",
    },
  ];
  const markup = html({
    agent: "KAI",
    supplier: false,
    initial: { ...thread, messages: [message], files },
  });
  expect(markup).toContain("/api/conversations/thread/originals/file");
  expect(markup).toContain("Descargar original de bases.pdf");
  expect(markup).toContain('value="file"');
  expect(markup).not.toContain("Descargar original de histórico.txt");
});

it.each([
  ["KAI", false],
  ["Bob", true],
] as const)(
  "lets %s's person view a kept PDF they uploaded, by its id, in a new tab",
  (agent, supplier) => {
    const message = {
      id: "m",
      role: "user" as const,
      text: "Lee el certificado",
      sources: [],
      createdAt: "2026-12-19T12:00:00Z",
    };
    const files = [
      {
        name: "nota.txt",
        messageId: "m",
        conversationId: "thread",
        originalId: "note",
      },
      {
        name: "certificado.pdf",
        messageId: "m",
        conversationId: "thread",
        originalId: "file",
      },
    ];
    const markup = html({
      agent,
      supplier,
      initial: { ...thread, messages: [message], files },
    });

    expect(markup).toMatch(
      /<a[^>]*href="\/api\/conversations\/thread\/originals\/file\/view"[^>]*target="_blank"[^>]*rel="noopener noreferrer"[^>]*aria-label="Ver original de certificado.pdf"/,
    );
    expect(markup).not.toContain("Ver original de nota.txt");
    expect(markup).toContain("Descargar original de nota.txt");
  },
);

it("links a PDF copied from an earlier chat to the upload it came from", () => {
  const message = {
    id: "m",
    role: "user" as const,
    text: "Reutiliza la licitación anterior",
    sources: [],
    createdAt: "2026-12-20T12:00:00Z",
  };
  const files = [
    {
      name: "bases.pdf",
      messageId: "m",
      conversationId: "thread",
      originalId: null,
      pdfSource: {
        attachmentId: "earlier-upload",
        conversationId: "earlier-chat",
        localId: "copy",
      },
    },
  ];
  const markup = html({
    agent: "KAI",
    supplier: false,
    initial: { ...thread, messages: [message], files },
  });
  const earlier = "/api/conversations/earlier-chat/originals/earlier-upload";

  expect(markup).toMatch(
    new RegExp(
      `<a[^>]*href="${earlier}/view"[^>]*aria-label="Ver original de bases.pdf"`,
    ),
  );
  expect(markup).toMatch(
    new RegExp(
      `<a[^>]*href="${earlier}"[^>]*aria-label="Descargar original de bases.pdf"`,
    ),
  );
  expect(markup).not.toContain('value="copy"');
  expect(markup).not.toContain('value="earlier-upload"');
});
