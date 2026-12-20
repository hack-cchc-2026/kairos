import { afterEach, expect, it, vi } from "vitest";
import { profiles, type AgentProfile } from "../src/profile";
import { runTurn, type Input } from "../src/server/agent";
import { invoke } from "../src/server/model";
import { RunTrace } from "../src/server/trace";
import { bodyFromText } from "../src/shared/univer";
import { answered, fakeModel } from "./fake-model";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const original: Input["artifact"] = {
  title: "Minuta",
  document: bodyFromText("Reunión del lunes."),
  documentId: "d",
  revision: 1,
  author: "user",
  createdAt: "2026-12-18T12:00:00.000Z",
};
const file = { id: "a", name: "bases.pdf", pages: ["Plazo de 30 días."] };
const editableBid = "Prepara un borrador de mi oferta en un documento editable";
const participation = "Prepara un borrador para postular con el PDF";

function request(text: string, artifact: Input["artifact"]): Input {
  return {
    conversationId: "c",
    ownerId: "u",
    history: [],
    text,
    artifact,
    files: [file],
  };
}

function turn(
  profile: AgentProfile,
  text: string,
  artifact: Input["artifact"],
) {
  return invoke(
    request(text, artifact),
    profile,
    AbortSignal.timeout(10000),
    () => {},
    new RunTrace("run", profile.id, "gpt-test"),
  );
}

function demoTurn(text: string, demo: AgentProfile["demo"]) {
  return runTurn(
    request(text, original),
    { ...profiles.bob, demo },
    AbortSignal.timeout(10000),
    () => {},
    "demo",
  );
}

it.each([
  editableBid,
  participation,
  "Resume el PDF y prepara un borrador para participar.",
  "Usa el PDF para preparar el borrador para ofertar.",
  "Prepara un documento editable para postular con el PDF.",
  "Necesito un borrador con el PDF para postular.",
  "Prepara en un documento editable mi oferta.",
  "Crea un borrador en un documento editable para postular.",
  "Prepara un borrador en un documento editable para poder postular con el PDF.",
  "Prepara un documento editable para poder presentar mi oferta.",
  "Necesito un documento editable para presentar mi oferta.",
  "Prepara mi oferta y crea un documento editable.",
  "¿Me recomiendas participar? Genera un documento editable.",
])(
  "keeps Bob's Oferta tools and withholds document writes for «%s»",
  async (text) => {
    const requests = fakeModel(() => ({ text: "Elige una licitación." }));
    await turn(profiles.bob, text, null);
    await turn(profiles.bob, text, original);

    expect(requests).toHaveLength(2);
    for (const { tools } of requests) {
      expect(tools).toEqual(
        expect.arrayContaining([
          "readOffer",
          "delegate",
          "readPages",
          "searchPages",
          "cite",
        ]),
      );
      expect(tools).not.toContain("createDocument");
      expect(tools).not.toContain("reviseDocument");
    }
  },
);

it.each([
  ["createDocument", participation, null],
  ["reviseDocument", editableBid, original],
] as const)("denies a forced %s for a bid", async (call, text, artifact) => {
  fakeModel((request) =>
    answered(request)
      ? { text: "Listo." }
      : {
          call,
          args: {
            title: "Oferta",
            paragraphs: [{ runs: [{ text: "Oferta" }] }],
          },
        },
  );

  await expect(turn(profiles.bob, text, artifact)).rejects.toThrow(
    "Tool denied: bob → " + call,
  );
});

it.each([
  editableBid,
  participation,
  "Lee el PDF y prepara mi oferta en un documento editable.",
])(
  "routes «%s» to Bob's scripted demo before the editable shortcut",
  async (text) => {
    const demo = async () => ({ text: "Elige una licitación.", refs: [] });
    const result = await demoTurn(text, demo);

    expect(result.text).toContain("Elige una licitación.");
    expect(result.draft).toBeUndefined();
    expect(result.refs).toEqual([]);
  },
);

it("never stages a generic bid if the demo has no scripted answer", async () => {
  const result = await demoTurn(participation, undefined);
  expect(result.draft).toBeUndefined();
});

it("keeps the supplier's bid workflow separate from KAI's editable documents", async () => {
  const requests = fakeModel(() => ({ text: "Listo." }));
  await turn(profiles.kai, editableBid, null);
  await turn(profiles.kai, participation, original);
  expect(requests[0].tools).toContain("createDocument");
  expect(requests[1].tools).toContain("reviseDocument");
});

it("keeps a tender topic available for ordinary minutes and titles", async () => {
  const requests = fakeModel(() => ({ text: "Listo." }));
  await turn(profiles.bob, "Prepara una minuta sobre licitaciones.", null);
  await turn(profiles.bob, "Cambia el título a Oferta.", original);
  await turn(profiles.bob, "Añade una sección sobre licitaciones.", original);
  expect(requests[0].tools).toContain("createDocument");
  expect(requests[1].tools).toContain("reviseDocument");
  expect(requests[2].tools).toContain("reviseDocument");
});

it("lets Bob read or edit a summary about participation as requested", async () => {
  const requests = fakeModel(() => ({ text: "Listo." }));
  await turn(
    profiles.bob,
    "Resume los requisitos para postular del PDF.",
    original,
  );
  await turn(
    profiles.bob,
    "Resume la oferta del PDF en un documento editable.",
    null,
  );
  await turn(
    profiles.bob,
    "Añade al borrador el plazo para postular del PDF.",
    original,
  );
  expect(requests[0].tools).not.toContain("reviseDocument");
  expect(requests[1].tools).toContain("createDocument");
  expect(requests[2].tools).toContain("reviseDocument");
});
