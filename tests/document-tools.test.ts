import { afterEach, expect, it, vi } from "vitest";
import { profiles } from "../src/profile";
import { runTurn } from "../src/server/agent";
import { toBody, toContent } from "../src/server/document-content";
import type { Artifact } from "../src/shared/contracts";
import { plainText, univerBody } from "../src/shared/univer";
import { answered, fakeModel, type ModelRequest } from "./fake-model";
import { userFormatted } from "./univer-editor";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const turn = (agent: "kai" | "bob", artifact: Artifact | null) =>
  runTurn(
    {
      conversationId: "c",
      ownerId: "u",
      text: "Redacta la minuta",
      history: [],
      files: [],
      artifact,
    },
    { ...profiles[agent], command: undefined },
    AbortSignal.timeout(10000),
    () => {},
    "live",
  );
const shown = (request: ModelRequest) =>
  JSON.parse(request.messages.at(-1)?.content ?? "{}").currentDocument;
const minuta = [
  { style: "heading1" as const, runs: [{ text: "Minuta" }] },
  { runs: [{ text: "Plazo: " }, { text: "30 días", bold: true }] },
];

it.each(["kai", "bob"] as const)(
  "%s writes a new editable document as formatted paragraphs",
  async (agent) => {
    const requests = fakeModel((request) =>
      answered(request)
        ? { text: "Listo." }
        : {
            call: "createDocument",
            args: { title: "Minuta", paragraphs: minuta },
          },
    );

    const result = await turn(agent, null);

    expect(requests[0].tools).toContain("createDocument");
    expect(requests[0].tools).not.toContain("reviseDocument");
    expect(requests[0].tools.some((name) => name.endsWith("Draft"))).toBe(
      false,
    );
    expect(shown(requests[0])).toBeNull();
    expect(result.draft).toEqual({ title: "Minuta", document: toBody(minuta) });
  },
);

it("revises the person's document from paragraphs it reads without Univer internals", async () => {
  const document = univerBody.parse(userFormatted());
  const artifact: Artifact = {
    title: "Alcance",
    document,
    documentId: "d",
    revision: 3,
    author: "user",
    createdAt: "2026-12-18T12:00:00.000Z",
  };
  const requests = fakeModel((request) => {
    if (answered(request)) return { text: "Listo." };
    const { title, paragraphs } = shown(request);
    const [heading, ...rest] = paragraphs;
    return {
      call: "reviseDocument",
      args: {
        title,
        paragraphs: [
          { ...heading, runs: [{ text: "Alcance del servicio" }] },
          ...rest,
        ],
      },
    };
  });

  const result = await turn("bob", artifact);
  const revised = result.draft?.document ?? document;

  expect(requests[0].tools).toContain("reviseDocument");
  expect(requests[0].tools).not.toContain("createDocument");
  expect(shown(requests[0])).toEqual({
    title: "Alcance",
    revision: 3,
    paragraphs: JSON.parse(JSON.stringify(toContent(document))),
  });
  expect(JSON.stringify(requests[0].messages)).not.toMatch(
    /dataStream|textRuns|paragraphStyle|startIndex|listId/,
  );
  expect(plainText(revised)).toBe(
    "Alcance del servicio\nEl contratista entrega\nCada mes\nUn informe",
  );
  const formatting = (body: typeof document) =>
    body.paragraphs.map((paragraph) => ({ ...paragraph, startIndex: 0 }));
  expect(formatting(revised)).toEqual(formatting(document));
  expect(revised.textRuns.map((run) => run.ts)).toEqual(
    document.textRuns.map((run) => run.ts),
  );
});

it("stages no document when the model sends text outside a run's single line", async () => {
  fakeModel((request) =>
    answered(request)
      ? { text: "No pude." }
      : {
          call: "createDocument",
          args: { title: "Minuta", paragraphs: [{ runs: [{ text: "a\nb" }] }] },
        },
  );

  expect((await turn("kai", null)).draft).toBeUndefined();
});
