import { describe, expect, it } from "vitest";
import { workspaceOf } from "../src/workspace/workspace";
import type { Stage, Workspace } from "../src/workspace/model";
import {
  attachmentId,
  awarded,
  bob,
  buyerPrivate,
  disposal,
  ficha,
  guided,
  kai,
  message,
  offer,
  openPayment,
  sendable,
  supplierPrivate,
  technical,
  tender,
  thread,
  written,
} from "./workspace-fixture";
import { offerPartNames } from "../src/shared/writers";
import type { Source } from "../src/shared/contracts";
import { DEMO_TENDER_ID } from "../src/tenders/demo";
import { bodyFromText } from "../src/shared/univer";

const stage = (workspace: Workspace, id: string): Stage => {
  const found = workspace.stages.find((stage) => stage.id === id);

  if (!found) throw new Error("Missing stage " + id);

  return found;
};
const statusOf = (workspace: Workspace, id: string) =>
  stage(workspace, id).status;
const documentOf = (workspace: Workspace, id: string) =>
  workspace.documents.find((document) => document.id === id);
const retained = (name = "Anterior.pdf") =>
  thread({
    files: [
      {
        name,
        messageId: "m1",
        conversationId: "chat",
        originalId: attachmentId,
      },
    ],
  });
const pending = {
  pending: { role: "bidder" as const, reason: "Falta el texto." },
};
// A draft whose amount is confirmed and that nothing blocks.
const ready = () => {
  const review = ficha().amountReview;

  if (!review) throw new Error("fixture");

  return ficha({ amountReview: { ...review, confirmed: true, blockers: [] } });
};

describe("the work plan", () => {
  it("names KAI's stages in the demo's order", () => {
    expect(
      workspaceOf(kai()).stages.map(({ name, short }) => [name, short]),
    ).toEqual([
      ["Analizar la oportunidad", "Oportunidad"],
      ["Revisar bases", "Bases"],
      ["Validar antecedentes", "Antecedentes"],
      ["Bases técnicas", "Bases técnicas"],
      ["Preparar anexos", "Anexos"],
      ["Revisión final", "Revisión"],
    ]);
  });

  it("keeps the two reviews separate from sending", () => {
    expect(
      workspaceOf(bob()).stages.map(({ name, short }) => [name, short]),
    ).toEqual([
      ["Analizar la oportunidad", "Oportunidad"],
      ["Revisar bases", "Bases"],
      ["Preparar anexos", "Anexos"],
      ["Oferta técnica", "Técnica"],
      ["Oferta económica", "Económica"],
      ["Revisión del comité", "Comité"],
      ["Revisión de la empresa", "Empresa"],
      ["Preparar el envío", "Envío"],
    ]);
  });

  it("starts a conversation with no Licitación on the first stage", () => {
    const workspace = workspaceOf(
      kai({ thread: thread({ tender: null }), technical: null }),
    );

    expect(workspace.stages.map((stage) => stage.status)).toEqual([
      "current",
      "pending",
      "pending",
      "pending",
      "pending",
      "pending",
    ]);
    expect(workspace.stages.flatMap((stage) => stage.steps)).toEqual([]);
  });

  it("never offers an out-of-scope cycle or a decision as a step", () => {
    const words =
      /\b(env[ií]a|enviar|publica|publicar|confirma|confirmar|elige|elegir|admisibilidad|riesgo|dudas)\b/i;

    for (const workspace of [workspaceOf(kai()), workspaceOf(bob())])
      for (const { name, reason, steps } of workspace.stages)
        expect(
          [name, reason ?? "", ...steps.map((step) => step.title)].join(" "),
        ).not.toMatch(words);
  });
});

describe("KAI's stages", () => {
  it("completes the opportunity once the Licitación anterior is rebuilt", () => {
    const rebuilt = workspaceOf(kai());
    const data = { ...ficha().data, previousTender: undefined };
    const missing = workspaceOf(
      kai({ thread: thread({ tender: ficha({ data }) }) }),
    );

    expect(statusOf(rebuilt, "opportunity")).toBe("done");
    expect(statusOf(missing, "opportunity")).toBe("current");
  });

  it("completes Revisar bases with written administrative Bases and flags a Pendiente", () => {
    const review = ficha().amountReview;
    if (!review?.bases) throw new Error("fixture");
    const [first, ...rest] = review.bases.administrative;
    const open = ficha({
      amountReview: {
        ...review,
        bases: {
          ...review.bases,
          administrative: [
            {
              ...first,
              text: {
                pending: { role: "legal", reason: "Define la garantía." },
              },
            },
            ...rest,
          ],
        },
      },
    });
    const flagged = stage(
      workspaceOf(kai({ thread: thread({ tender: open }) })),
      "bases",
    );

    expect(statusOf(workspaceOf(kai()), "bases")).toBe("done");
    expect(flagged.status).toBe("review");
    expect(flagged.reason).toContain("1");
  });

  it("flags Validar antecedentes while an interview answer is missing", () => {
    const answers = { objective: "Limpiar" };
    const waiting = ficha({ review: guided({ answers }) });
    const flagged = stage(
      workspaceOf(kai({ thread: thread({ tender: waiting }) })),
      "antecedents",
    );

    expect(flagged.status).toBe("review");
    expect(flagged.reason).toContain("4");
  });

  it("flags Validar antecedentes while an observation waits for a decision", () => {
    const open = ficha({ review: guided({ blocks: [openPayment] }) });
    const decided = ficha({
      review: guided({
        blocks: [
          {
            ...openPayment,
            decisions: [{ id: "payment", status: "rejected" }],
          },
        ],
      }),
    });

    expect(
      statusOf(
        workspaceOf(kai({ thread: thread({ tender: open }) })),
        "antecedents",
      ),
    ).toBe("review");
    expect(
      statusOf(
        workspaceOf(kai({ thread: thread({ tender: decided }) })),
        "antecedents",
      ),
    ).toBe("done");
  });

  it("flags Bases técnicas while KAI's proposal is open", () => {
    const quiet = technical({
      clauses: technical().clauses.map((clause) => ({
        ...clause,
        pending: null,
      })),
    });
    const flagged = stage(workspaceOf(kai()), "technical");

    expect(flagged.status).toBe("review");
    expect(flagged.reason).toContain("1");
    expect(statusOf(workspaceOf(kai({ technical: quiet })), "technical")).toBe(
      "done",
    );
  });

  it("flags Bases técnicas while a clause is a Pendiente", () => {
    const review = ficha().amountReview;
    if (!review?.bases) throw new Error("fixture");
    const [first, ...rest] = review.bases.technical;
    const open = ficha({
      amountReview: {
        ...review,
        bases: {
          ...review.bases,
          technical: [
            {
              ...first,
              text: {
                pending: { role: "requester", reason: "Define el alcance." },
              },
            },
            ...rest,
          ],
        },
      },
    });
    const quiet = technical({
      clauses: technical().clauses.map((clause) => ({
        ...clause,
        pending: null,
      })),
    });
    const flagged = stage(
      workspaceOf(kai({ thread: thread({ tender: open }), technical: quiet })),
      "technical",
    );

    expect(flagged.status).toBe("review");
    expect(flagged.reason).toContain("Bases técnicas");
  });

  it("completes Preparar anexos once the Anexos are defined", () => {
    const review = ficha().amountReview;
    if (!review) throw new Error("fixture");
    const none = ficha({ amountReview: { ...review, annexes: [] } });

    expect(statusOf(workspaceOf(kai()), "annexes")).toBe("done");
    expect(
      statusOf(
        workspaceOf(kai({ thread: thread({ tender: none }) })),
        "annexes",
      ),
    ).not.toBe("done");
  });

  it("flags the final review only for a confirmed amount with nothing blocking", () => {
    const review = ficha().amountReview;
    if (!review) throw new Error("fixture");
    const ready = ficha({
      amountReview: { ...review, confirmed: true, blockers: [] },
    });
    const blocked = ficha({ amountReview: { ...review, confirmed: true } });
    const unconfirmed = ficha({ amountReview: { ...review, blockers: [] } });
    const final = (tender: ReturnType<typeof ficha>) =>
      statusOf(workspaceOf(kai({ thread: thread({ tender }) })), "final");

    expect(final(ready)).toBe("review");
    expect(final(blocked)).not.toBe("review");
    expect(final(unconfirmed)).not.toBe("review");
  });

  it("closes the plan once the Licitación is published", () => {
    const published = workspaceOf(
      kai({
        thread: thread({ tender: ficha({ status: "published" }) }),
        technical: null,
      }),
    );

    expect(statusOf(published, "final")).toBe("done");
    expect(published.stages.map((stage) => stage.status)).not.toContain(
      "review",
    );
    expect(published.stages.map((stage) => stage.status)).not.toContain(
      "current",
    );
    expect(published.closed).toBe(true);
  });

  it("waits for nothing once the Licitación is published", () => {
    const published = ficha({
      status: "published",
      review: guided({ answers: {} }),
    });

    expect(
      statusOf(
        workspaceOf(kai({ thread: thread({ tender: published }) })),
        "antecedents",
      ),
    ).toBe("done");
  });

  it("lists the first three sections of the stage's document as steps", () => {
    const technicalStage = stage(workspaceOf(kai()), "technical");
    const bases = stage(workspaceOf(kai()), "bases");

    expect(technicalStage.steps).toEqual([
      {
        title: "Alcance del servicio",
        status: "pending",
        place: { document: "technical", section: "t1" },
      },
      {
        title: "Disposición final de residuos",
        status: "pending",
        place: { document: "technical", section: "t2" },
      },
    ]);
    expect(bases.steps.map((step) => step.status)).toEqual(["done", "done"]);
    expect(stage(workspaceOf(kai()), "antecedents").steps).toHaveLength(3);
  });
});

describe("Bob's stages", () => {
  it("completes the opportunity once the three areas give a recommendation", () => {
    const rest = { ...sendable(), legalViability: undefined };

    expect(statusOf(workspaceOf(bob()), "opportunity")).toBe("done");
    expect(
      statusOf(workspaceOf(bob({ offer: offer(rest) })), "opportunity"),
    ).toBe("current");
  });

  it("lists each written area of the Viabilidad as a step of the opportunity", () => {
    const rest = { ...sendable(), economicViability: undefined };
    const steps = stage(
      workspaceOf(bob({ offer: offer(rest) })),
      "opportunity",
    ).steps;

    expect(steps.map((step) => step.title)).toEqual([
      "Viabilidad · Legal",
      "Viabilidad · Técnica",
    ]);
    expect(steps[0].place).toEqual({
      document: "offer",
      section: "viability.legal",
    });
  });

  it("keeps the economic stage open while a Partida lacks its APU", () => {
    const rest = { ...sendable(), apu: undefined };

    expect(statusOf(workspaceOf(bob({ offer: offer(rest) })), "economic")).toBe(
      "current",
    );
  });

  it("completes Revisar bases once the Oferta stores its Dudas", () => {
    const rest = { ...sendable(), doubts: undefined };

    expect(statusOf(workspaceOf(bob()), "bases")).toBe("done");
    expect(
      statusOf(workspaceOf(bob({ offer: offer(rest) })), "bases"),
    ).not.toBe("done");
  });

  it.each([
    ["annexes", "annexes"],
    ["technical", "technical"],
    ["economic", "economic"],
  ] as const)(
    "completes the %s stage only when its part is stored and sendable",
    (id, part) => {
      const rest = { ...sendable(), [part]: undefined };

      expect(statusOf(workspaceOf(bob()), id)).toBe("done");
      expect(statusOf(workspaceOf(bob({ offer: offer(rest) })), id)).not.toBe(
        "done",
      );
    },
  );

  it("keeps a stored part open while a section is missing", () => {
    const data = sendable();
    const partial = offer({ ...data, technical: { metodologia: "Texto." } });

    expect(statusOf(workspaceOf(bob({ offer: partial })), "technical")).toBe(
      "current",
    );
  });

  it("leaves a sent Oferta with no stage in progress", () => {
    const rest = { ...sendable(), doubts: undefined };
    const sent = workspaceOf(
      bob({
        offer: offer(rest, {
          status: "submitted",
          submittedAt: "2026-12-19T15:00:00.000Z",
        }),
      }),
    );

    expect(statusOf(sent, "bases")).toBe("pending");
    expect(sent.stages.map((stage) => stage.status)).not.toContain("current");
  });

  it("flags the stage whose part holds a Pendiente", () => {
    const data = sendable();
    const technicalPart = { ...data.technical, metodologia: pending };
    const flagged = stage(
      workspaceOf(bob({ offer: offer({ ...data, technical: technicalPart }) })),
      "technical",
    );

    expect(flagged.status).toBe("review");
    expect(flagged.reason).toContain("Falta el texto.");
    expect(
      statusOf(
        workspaceOf(
          bob({ offer: offer({ ...data, technical: technicalPart }) }),
        ),
        "annexes",
      ),
    ).toBe("done");
  });

  it("flags the final review when nothing blocks the Oferta, and closes it once sent", () => {
    const rest = { ...sendable(), annexes: undefined };
    const sent = workspaceOf(
      bob({
        offer: offer(sendable(), {
          status: "submitted",
          submittedAt: "2026-12-19T15:00:00.000Z",
        }),
      }),
    );

    const report = { revision: 30, findings: [] };
    const ready = offer({
      ...sendable(),
      buyerReview: report,
      bidderReview: report,
    });
    expect(statusOf(workspaceOf(bob({ offer: ready })), "final")).toBe(
      "review",
    );
    expect(
      statusOf(workspaceOf(bob({ offer: offer(rest) })), "final"),
    ).not.toBe("review");
    expect(statusOf(sent, "final")).toBe("done");
    expect(sent.stages.map((stage) => stage.status)).not.toContain("review");
  });

  it("lists the Oferta's sections of each part as steps", () => {
    expect(
      stage(workspaceOf(bob()), "technical").steps.map((step) => step.place),
    ).toEqual([
      { document: "offer", section: "technical.metodologia" },
      { document: "offer", section: "technical.seguridad" },
    ]);
    expect(
      stage(workspaceOf(bob()), "opportunity").steps.map((step) => step.title),
    ).toEqual([
      "Viabilidad · Legal",
      "Viabilidad · Económica",
      "Viabilidad · Técnica",
    ]);
  });
});

describe("the documents", () => {
  it("files KAI's documents in the demo's folders with the editor that owns each", () => {
    const workspace = workspaceOf(
      kai({
        thread: thread({
          artifact: {
            title: "Minuta",
            document: bodyFromText("Texto"),
            documentId: "d-1",
            revision: 2,
            author: "user",
            createdAt: "2026-12-18T12:30:00.000Z",
          },
        }),
      }),
    );

    expect(
      workspace.documents.map(({ id, folder, view, source }) => [
        id,
        folder,
        view.kind,
        source,
      ]),
    ).toEqual([
      ["attachment:" + awarded.attachmentId, "Antecedentes", "original", true],
      ["previous", "Antecedentes", "reader", true],
      ["ficha", "Documentos de licitación", "ficha", false],
      ["technical", "Documentos de licitación", "technical", false],
      ["administrative", "Documentos de licitación", "reader", true],
      ["annexes", "Documentos de licitación", "reader", true],
      ["draft", "Documentos de licitación", "draft", false],
    ]);
  });

  it("shows only the documents whose data exists", () => {
    const workspace = workspaceOf(
      kai({ thread: thread({ tender: null, messages: [] }), technical: null }),
    );

    expect(workspace.documents).toEqual([]);
  });

  it("opens an uploaded PDF as its original, read at each cited page with its Citas", () => {
    const document = documentOf(
      workspaceOf(kai({ thread: retained() })),
      "attachment:" + awarded.attachmentId,
    );

    expect(document?.view).toEqual({
      kind: "original",
      original: { conversationId: "chat", attachmentId },
      pages: [
        {
          number: 2,
          section: {
            id: "page-2",
            title: "Página 2",
            body: "Acta de adjudicación.\nMonto adjudicado: $234.892.700",
            passages: [{ label: "Anterior.pdf · pág. 2", source: awarded }],
          },
        },
      ],
    });
  });

  it("finds the original by the attachment's id whatever the file is called now", () => {
    const document = documentOf(
      workspaceOf(kai({ thread: retained("Acta renombrada") })),
      "attachment:" + awarded.attachmentId,
    );

    expect(document?.title).toBe("Anterior.pdf");
    expect(document?.view).toMatchObject({
      kind: "original",
      original: { conversationId: "chat", attachmentId },
    });
  });

  it("keeps the pages' text of a PDF whose original the installation did not keep", () => {
    const document = documentOf(
      workspaceOf(kai()),
      "attachment:" + awarded.attachmentId,
    );

    expect(document?.view).toMatchObject({
      kind: "original",
      original: null,
      pages: [{ number: 2, section: { id: "page-2", title: "Página 2" } }],
    });
  });

  it("reads a TXT as text, kept original or not", () => {
    const note = { ...awarded, name: "Acta.txt" };
    const kinds = [null, attachmentId].map(
      (originalId) =>
        documentOf(
          workspaceOf(
            kai({
              thread: thread({
                tender: ficha({
                  sources: { "previousTender.awardedAmount": note },
                }),
                messages: [],
                files: [
                  {
                    name: "Acta.txt",
                    messageId: "m1",
                    conversationId: "chat",
                    originalId,
                  },
                ],
              }),
            }),
          ),
          "attachment:" + attachmentId,
        )?.view.kind,
    );

    expect(kinds).toEqual(["reader", "reader"]);
  });

  it("gives the technical Bases one section per clause with its Cita", () => {
    const document = documentOf(workspaceOf(kai()), "technical");

    expect(document?.view).toEqual({
      kind: "technical",
      sections: [
        expect.objectContaining({
          id: "t1",
          title: "Alcance del servicio",
          passages: [],
        }),
        expect.objectContaining({
          id: "t2",
          passages: [
            { label: "Anterior.pdf · pág. 3", source: { ...disposal } },
          ],
        }),
      ],
    });
  });

  it("files Bob's public Licitación and the Oferta", () => {
    const workspace = workspaceOf(bob());

    expect(
      workspace.documents.map(({ id, folder, view, source }) => [
        id,
        folder,
        view.kind,
        source,
      ]),
    ).toEqual([
      ["tender-ficha", "Licitación", "reader", true],
      ["tender-bases", "Licitación", "reader", true],
      ["tender-annexes", "Licitación", "reader", true],
      ["offer", "Mi oferta", "offer", false],
    ]);
  });

  it("calls the published schedule Cronograma, the glossary's word", () => {
    const document = documentOf(workspaceOf(bob()), "tender-ficha");
    const sections =
      document?.view.kind === "reader" ? document.view.sections : [];

    expect(sections.find(({ id }) => id === "cronograma")).toMatchObject({
      title: "Cronograma",
    });
    expect(JSON.stringify(sections)).not.toContain("Calendario");
  });

  it("keeps a technical and an administrative clause apart when they share an id", () => {
    const [clause] = tender.bases.technical;
    const twin = { ...tender.bases.administrative[0], id: clause.id };
    const workspace = workspaceOf(
      bob({
        offer: offer(sendable(), {
          tender: {
            ...offer().tender,
            bases: { technical: [clause], administrative: [twin] },
          },
        }),
      }),
    );
    const document = documentOf(workspace, "tender-bases");
    const ids =
      document?.view.kind === "reader"
        ? document.view.sections.map(({ id }) => id)
        : [];

    expect(ids).toEqual([
      "technical." + clause.id,
      "administrative." + clause.id,
    ]);
    expect(
      workspace.graph.nodes.filter(({ key }) =>
        key.startsWith("section:tender-bases:"),
      ),
    ).toHaveLength(2);
  });

  it("files the Borrador of Bob's conversation, with or without an Oferta", () => {
    const artifact = {
      title: "Minuta",
      document: bodyFromText("Texto"),
      documentId: "d-1",
      revision: 3,
      author: "user" as const,
      createdAt: "2026-12-18T12:30:00.000Z",
    };
    const withOffer = workspaceOf(
      bob({ thread: thread({ tender: null, artifact }) }),
    );
    const alone = workspaceOf(
      bob({ thread: thread({ tender: null, artifact }), offer: null }),
    );

    expect(documentOf(withOffer, "draft")).toMatchObject({
      title: "Minuta",
      folder: "Mi oferta",
      meta: "Versión 3",
      view: { kind: "draft" },
    });
    expect(alone.documents.map(({ id }) => id)).toEqual(["draft"]);
    expect(alone.entries.find((entry) => entry.id === "draft:3")).toMatchObject(
      { who: "Tú", action: "Guardaste el Borrador" },
    );
  });

  it("makes every document read-only once the Oferta is sent", () => {
    const sent = workspaceOf(
      bob({
        offer: offer(sendable(), {
          status: "submitted",
          submittedAt: "2026-12-19T15:00:00.000Z",
        }),
      }),
    );

    expect(sent.documents.every((document) => document.source)).toBe(true);
  });
});

describe("the history", () => {
  it("records each assistant reply with Citas, newest first", () => {
    const workspace = workspaceOf(
      kai({
        thread: thread({
          messages: [
            message("m1", "assistant", 1, [awarded]),
            message("m2", "user", 2, [awarded]),
            message("m3", "assistant", 3),
            message("m4", "assistant", 9, [awarded]),
          ],
        }),
        technical: null,
      }),
    );
    const replies = workspace.entries.filter((entry) =>
      entry.id.startsWith("message:"),
    );

    expect(replies.map((entry) => [entry.id, entry.at, entry.who])).toEqual([
      ["message:m4", "2026-12-18T12:09:00.000Z", "KAI"],
      ["message:m1", "2026-12-18T12:01:00.000Z", "KAI"],
    ]);
    expect(replies[0].passages).toEqual([
      { label: "Anterior.pdf · pág. 2", source: awarded },
    ]);
    expect(replies[0].places).toEqual([
      { document: "attachment:" + awarded.attachmentId, section: "page-2" },
    ]);
  });

  it("records Bob's replies with Citas beside the Oferta", () => {
    const workspace = workspaceOf(
      bob({
        thread: thread({
          tender: null,
          files: [],
          messages: [message("m1", "assistant", 1, [awarded])],
        }),
      }),
    );

    expect(
      workspace.entries.map((entry) => [entry.id, entry.who, entry.places]),
    ).toContainEqual(["message:m1", "Bob", []]);
  });

  it("records the clause history with its change", () => {
    const entries = workspaceOf(kai()).entries;
    const proposed = entries.find((entry) => entry.id === "technical:t2:3");
    const edited = entries.find((entry) => entry.id === "technical:t1:2");

    expect(proposed).toMatchObject({
      at: "2026-12-18T12:08:00.000Z",
      who: "KAI",
      stage: "technical",
      version: 3,
      places: [{ document: "technical", section: "t2" }],
      change: {
        before: tender.bases.technical[1].text,
        after: buyerPrivate.proposal,
      },
    });
    expect(edited).toMatchObject({ who: "Tú", stage: "technical" });
    expect(edited?.change).toBeUndefined();
  });

  it("keeps the clause history once the Licitación is published", () => {
    const published = workspaceOf(
      kai({
        thread: thread({ tender: ficha({ status: "published" }) }),
        technical: null,
      }),
    );

    expect(
      published.entries.flatMap(({ id }) =>
        id.startsWith("technical:") ? [id] : [],
      ),
    ).toEqual(["technical:t2:3", "technical:t1:2"]);
  });

  it("leaves out a change to a clause the Bases no longer hold", () => {
    const gone = ficha({
      technicalChanges: [
        { ...(ficha().technicalChanges ?? [])[0], clauseId: "t9" },
      ],
    });

    expect(
      workspaceOf(kai({ thread: thread({ tender: gone }) })).entries.map(
        ({ id }) => id,
      ),
    ).not.toContain("technical:t9:3");
  });

  it("records the Borrador's current revision and author", () => {
    const entries = workspaceOf(
      kai({
        thread: thread({
          artifact: {
            title: "Minuta",
            document: bodyFromText("Texto"),
            documentId: "d-1",
            revision: 2,
            author: "assistant",
            createdAt: "2026-12-18T12:30:00.000Z",
          },
        }),
      }),
    ).entries;

    // Saved after every reply of the fixture, so it reads first.
    expect(entries[0]).toMatchObject({
      id: "draft:2",
      at: "2026-12-18T12:30:00.000Z",
      who: "KAI",
      version: 2,
      places: [{ document: "draft" }],
    });
  });

  it("records the confirmed amount the Ficha exposes", () => {
    const review = ficha().amountReview;
    if (!review) throw new Error("fixture");
    const confirmed = ficha({ amountReview: { ...review, confirmed: true } });

    expect(
      workspaceOf(kai({ thread: thread({ tender: confirmed }) })).entries,
    ).toContainEqual(
      expect.objectContaining({
        id: "amount",
        who: "Tú",
        stage: "final",
        detail: "$125.000.000 CLP",
      }),
    );
    expect(workspaceOf(kai()).entries.map((entry) => entry.id)).not.toContain(
      "amount",
    );
  });

  it("records when the Oferta was sent", () => {
    const sent = workspaceOf(
      bob({
        offer: offer(sendable(), {
          status: "submitted",
          submittedAt: "2026-12-19T15:00:00.000Z",
        }),
      }),
    );

    expect(sent.entries[0]).toMatchObject({
      id: "sent",
      at: "2026-12-19T15:00:00.000Z",
      who: "Tú",
      stage: "final",
    });
    expect(workspaceOf(bob()).entries.map((entry) => entry.id)).not.toContain(
      "sent",
    );
  });

  it("records each stored write of the Oferta under its Paso, and the send once", () => {
    const sent = workspaceOf(
      bob({
        offer: offer(sendable(), {
          status: "submitted",
          submittedAt: "2026-12-19T15:00:00.000Z",
          history: [
            written(1, "legalViability", "assistant", 20),
            written(2, "economic", "user", 21),
            written(3, "buyerReview", "assistant", 22),
          ],
        }),
      }),
    );
    const entry = (id: string) => sent.entries.find((entry) => entry.id === id);

    expect(entry("offer:1")).toMatchObject({
      at: "2026-12-18T12:20:00.000Z",
      who: "Bob",
      stage: "opportunity",
      action: "Actualizó la Oferta",
      detail: "Viabilidad legal",
      version: 1,
      passages: [],
      places: [{ document: "offer" }],
    });
    expect(entry("offer:2")).toMatchObject({
      who: "Tú",
      stage: "economic",
      action: "Editaste la Oferta",
      detail: "Oferta económica",
      version: 2,
    });
    expect(entry("offer:3")).toMatchObject({
      who: "Bob",
      stage: "buyerReview",
      action: "Revisó la Oferta",
      detail: "Revisión adversarial del comité evaluador",
    });
    expect(
      sent.entries.flatMap(({ id, stage }) => (stage === "final" ? [id] : [])),
    ).toEqual(["sent"]);
  });

  it("files a write of every part of the Oferta under one of Bob's Pasos", () => {
    const workspace = workspaceOf(
      bob({
        offer: offer(sendable(), {
          history: offerPartNames.map((part, i) =>
            written(i + 1, part, "assistant", i),
          ),
        }),
      }),
    );
    const stages = workspace.stages.map(({ id }) => id);
    const filed = workspace.entries.flatMap(({ id, stage }) =>
      id.startsWith("offer:") ? [stage] : [],
    );

    expect(filed).toHaveLength(offerPartNames.length);
    for (const stage of filed) expect(stages).toContain(stage);
  });
});

describe("the graph", () => {
  it("links the Licitación to documents, sections and cited passages", () => {
    const { nodes, edges } = workspaceOf(kai()).graph;
    const kinds = new Map(nodes.map((node) => [node.key, node.kind]));
    const passage = "passage:" + awarded.attachmentId + ":2:" + awarded.quote;

    expect(kinds.get("tender")).toBe("current");
    expect(kinds.get("previous")).toBe("previous");
    expect(kinds.get("doc:technical")).toBe("document");
    expect(kinds.get("section:technical:t2")).toBe("section");
    expect(kinds.get(passage)).toBe("passage");
    expect(edges).toEqual(
      expect.arrayContaining([
        ["tender", "previous"],
        ["tender", "doc:technical"],
        ["doc:technical", "section:technical:t2"],
        ["section:previous:previousTender.awardedAmount", passage],
        ["section:ficha:licitacion-anterior", passage],
      ]),
    );
    expect(nodes.find((node) => node.key === passage)?.source).toEqual(awarded);
  });

  it("only draws edges between nodes it holds", () => {
    for (const workspace of [workspaceOf(kai()), workspaceOf(bob())]) {
      const keys = new Set(workspace.graph.nodes.map((node) => node.key));

      expect(workspace.graph.edges.flat().every((key) => keys.has(key))).toBe(
        true,
      );
    }
  });

  it("draws each datum and link once when two areas quote the same datum", () => {
    const data = sendable();
    const { legalViability: legal, economicViability: economic } = data;
    if (!legal || !economic) throw new Error("fixture");
    const twice = {
      ...legal,
      citations: [...legal.citations, ...economic.citations],
    };
    const { nodes, edges } = workspaceOf(
      bob({ offer: offer({ ...data, legalViability: twice }) }),
    ).graph;

    expect(new Set(nodes.map((node) => node.key)).size).toBe(nodes.length);
    expect(new Set(edges.map((edge) => edge.join(" "))).size).toBe(
      edges.length,
    );
  });

  it("keeps the same keys on every read", () => {
    expect(workspaceOf(kai()).graph).toEqual(workspaceOf(kai()).graph);
  });

  it("links each Criterio to the technical sections that answer it", () => {
    expect(workspaceOf(bob()).graph.edges).toEqual(
      expect.arrayContaining([
        [
          "section:tender-ficha:criterion-c-technical",
          "section:offer:technical.metodologia",
        ],
        [
          "section:tender-ficha:criterion-c-technical",
          "section:offer:technical.seguridad",
        ],
      ]),
    );
  });

  it("links each Viabilidad check to the tender datum it quotes", () => {
    const { nodes, edges } = workspaceOf(bob()).graph;

    expect(
      nodes.find((node) => node.key === "datum:general.buyer.region"),
    ).toMatchObject({
      kind: "passage",
      title: "Región Metropolitana",
      place: { document: "tender-ficha", section: "datos-generales" },
    });
    expect(edges).toEqual(
      expect.arrayContaining([
        ["section:offer:viability.technical", "datum:general.buyer.region"],
        ["section:tender-ficha:datos-generales", "datum:general.buyer.region"],
      ]),
    );
  });
});

describe("what each side may see", () => {
  it("keeps the buyer's private parts out of Bob's workspace", () => {
    const text = JSON.stringify(
      workspaceOf(bob({ thread: thread(), technical: technical() })),
    );

    for (const marker of Object.values(buyerPrivate))
      expect(text).not.toContain(marker);
  });

  it("keeps the buyer's attachments out of Bob's workspace, even those the published Bases cite", () => {
    const published = structuredClone(tender);
    published.bases.technical[1] = {
      ...published.bases.technical[1],
      origin: {
        kind: "previous-tender",
        citation: { attachmentId, page: disposal.page, quote: disposal.quote },
      },
    };
    const certificate = "9d43c1e5-7f0a-4c55-8e2b-3c1c5f0e8a11";
    const own: Source = {
      attachmentId: certificate,
      page: 1,
      quote: "Vigente hasta 2027",
      name: "Certificado.pdf",
    };
    const text = JSON.stringify(
      workspaceOf(
        bob({
          thread: thread({
            tender: ficha(),
            messages: [message("m1", "assistant", 1, [own])],
            files: [
              {
                name: "Certificado.pdf",
                messageId: "m1",
                conversationId: "supplier-chat",
                originalId: certificate,
              },
            ],
          }),
          offer: offer(sendable(), {
            tender: { id: DEMO_TENDER_ID, ...published },
          }),
        }),
      ),
    );

    expect(text).toContain("attachment:" + certificate);
    expect(text).not.toContain(attachmentId);
    expect(text).not.toContain(awarded.name);
    expect(text).not.toContain("Acta de adjudicación");
    expect(text).not.toContain(disposal.quote);
  });

  it("keeps the supplier's private parts out of KAI's workspace", () => {
    const text = JSON.stringify(workspaceOf(kai({ offer: offer() })));

    for (const marker of Object.values(supplierPrivate))
      expect(text).not.toContain(marker);
  });

  it("shows each side its own private parts", () => {
    expect(JSON.stringify(workspaceOf(kai()))).toContain(
      buyerPrivate.previousCode,
    );
    expect(JSON.stringify(workspaceOf(bob()))).toContain(
      supplierPrivate.reason,
    );
  });
});

describe("the phase", () => {
  it.each([
    [
      "no Licitación",
      kai({ thread: thread({ tender: null }), technical: null }),
      "preparing",
    ],
    ["a draft that something blocks", kai(), "preparing"],
    [
      "a draft ready for its final review",
      kai({ thread: thread({ tender: ready() }) }),
      "reviewing",
    ],
    [
      "a published Licitación",
      kai({ thread: thread({ tender: ficha({ status: "published" }) }) }),
      "published",
    ],
    ["an Oferta with blockers", bob({ offer: offer({}) }), "preparing"],
    ["an Oferta nothing blocks", bob(), "reviewing"],
    [
      "a sent Oferta",
      bob({
        offer: offer(sendable(), {
          status: "submitted",
          submittedAt: "2026-12-19T15:00:00.000Z",
        }),
      }),
      "sent",
    ],
  ] as const)("reads %s", (_, input, phase) => {
    expect(workspaceOf(input).phase).toBe(phase);
  });

  it("carries the header of the Licitación", () => {
    const workspace = workspaceOf(bob());

    expect(workspace).toMatchObject({
      agent: "Bob",
      title: tender.general.name,
      entity: tender.general.buyer.name,
      code: null,
      closing: tender.schedule.closing,
      closed: false,
    });
    expect(workspace.short.length).toBeLessThanOrEqual(48);
  });

  it("names the workspace after the Licitación, whatever the first message said", () => {
    const asked = "Evalúa si me conviene participar en esta licitación.";

    expect(workspaceOf(bob({ title: asked })).title).toBe(tender.general.name);
    expect(workspaceOf(kai({ title: asked })).title).toBe(tender.general.name);
  });

  it("keeps the conversation's title while the Licitación has no name", () => {
    const unnamed = ficha();
    const general = unnamed.data.general;
    if (!general) throw new Error("fixture");
    const pending = {
      ...general,
      name: { pending: { role: "procurement" as const, reason: "Falta." } },
    };

    expect(
      workspaceOf(
        kai({
          title: "Minuta",
          thread: thread({
            tender: { ...unnamed, data: { ...unnamed.data, general: pending } },
          }),
        }),
      ).title,
    ).toBe("Minuta");
    expect(
      workspaceOf(kai({ title: "Minuta", thread: thread({ tender: null }) }))
        .title,
    ).toBe("Minuta");
  });
});
