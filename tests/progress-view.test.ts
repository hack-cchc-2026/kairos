import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Messages } from "../src/app/chat/thread";
import { profiles, sharedTools } from "../src/profile";
import { message, thread } from "./workspace-fixture";

const neutral = "Trabajando en tu solicitud";

function conversation(pending: string, activity = "readPages") {
  return renderToStaticMarkup(
    createElement(Messages, {
      agent: "KAI",
      thread: thread(),
      pending: pending ? { kind: "sending", text: pending } : null,
      activity,
      reply: "Estoy revisando",
    }),
  );
}
const progressOf = (activity: string) =>
  conversation("Revisa los plazos", activity);
const title = (markup: string) =>
  markup.match(/data-slot="trace-title"[^>]*>([^<]*)</)?.[1];

it("announces Progreso only while the reply is pending", () => {
  const markup = conversation("Revisa los plazos");
  expect(markup).toContain('role="status"');
  expect(markup).toContain("Progreso · Leyendo los adjuntos");
  expect(conversation("")).not.toContain("Leyendo los adjuntos");
});

describe("Progreso in Spanish for KAI and Bob (#113)", () => {
  it.each([
    ["readPages", "Leyendo los adjuntos"],
    ["cite", "Verificando las citas"],
    ["history-analyst · readPages", "Leyendo los adjuntos"],
    ["history-analyst · cite", "Verificando las citas"],
    ["history-analyst", "Revisando la Licitación anterior"],
    ["registerNeed", "Registrando el requerimiento"],
    [
      "history-analyst · reconstructTender",
      "Reconstruyendo la Licitación anterior",
    ],
    ["bases-writer · draftSections", "Redactando las Bases"],
    ["budget-estimator · estimatePrices", "Comparando precios de insumos"],
    ["budget-estimator · planProcess", "Calculando el Tramo y el Cronograma"],
    ["legal-analyst · fillAnnexes", "Completando los anexos"],
    ["technical-analyst · writeApuStructure", "Armando la Cubicación"],
    ["financial-analyst · priceSupplies", "Poniendo precio a los insumos"],
    ["buyer-advocate · recordReview", "Guardando el informe de revisión"],
    ["createDocument", "Redactando el borrador"],
    ["reviseDocument", "Actualizando el borrador"],
  ])("shows %s as «%s» without the internal name", (activity, phrase) => {
    const markup = progressOf(activity);
    expect(title(markup)).toBe("Progreso · " + phrase);
    for (const name of activity.split(" · "))
      expect(markup).not.toContain(name);
  });

  it("shows a neutral phrase before KAI or Bob uses a tool", () => {
    expect(title(progressOf("Trabajando"))).toBe("Progreso · " + neutral);
    expect(title(progressOf(""))).toBe("Progreso · " + neutral);
  });

  it.each([
    "exportLedger",
    "acme-analyst · deleteOffer",
    'readPages {"file":"Anterior.pdf","pages":[1,2]}',
    "toString",
    "constructor",
  ])("shows a neutral phrase instead of %j", (activity) => {
    const markup = progressOf(activity);
    expect(title(markup)).toBe("Progreso · " + neutral);
    expect(markup).not.toContain(activity);
  });

  it("gives every tool and Subagente of KAI and Bob its own phrase", () => {
    const names = new Set<string>([
      ...sharedTools,
      "createDraft",
      "reviseDraft",
      "createDocument",
      "reviseDocument",
    ]);
    for (const profile of Object.values(profiles)) {
      for (const tool of profile.tools) names.add(tool.name);
      for (const spec of profile.subagents) {
        names.add(spec.name);
        for (const tool of spec.tools)
          names.add(typeof tool === "string" ? tool : tool.name);
      }
    }
    for (const name of names) {
      const phrase = title(progressOf(name));
      expect(phrase).not.toBe("Progreso · " + neutral);
      expect(phrase).not.toBe("Progreso · " + name);
    }
  });
});

it("names the scroll button in Spanish for screen readers", () => {
  const markup = renderToStaticMarkup(
    createElement(Messages, {
      agent: "Bob",
      thread: thread({ messages: [message("m1", "user", 1)] }),
      pending: null,
      activity: "",
      reply: "",
    }),
  );
  expect(markup).toContain(">Ir al último mensaje<");
  expect(markup).not.toContain("Scroll to");
});

it("keeps saved and streaming authors accessible without a visible byline", () => {
  const markup = conversation("Revisa los plazos");
  expect(markup).toContain("Estoy revisando");
  expect(markup).not.toContain("<img");
  expect(markup).not.toContain(">KAI<");
  expect(markup.match(/aria-label="KAI"/g)).toHaveLength(3);
  expect(markup.match(/aria-label="Tú"/g)).toHaveLength(3);
});

it("keeps the simulation notice without repeating the agent in the chat", () => {
  const prefix = "KAI · Modo de prueba · ";
  const markup = renderToStaticMarkup(
    createElement(Messages, {
      agent: "KAI",
      thread: thread({
        messages: [
          { ...message("m1", "user", 1), text: prefix + "cita" },
          { ...message("m2", "assistant", 2), text: prefix + "respuesta" },
        ],
      }),
      pending: { kind: "sending", text: "Otra pregunta" },
      activity: "Preparando",
      reply: prefix + "avance",
    }),
  );
  expect(markup).toContain(prefix + "cita");
  expect(markup).toContain(">Modo de prueba · respuesta<");
  expect(markup).toContain(">Modo de prueba · avance<");
});

it("omits either agent's duplicate management table but keeps evidence and ordinary tables", () => {
  const text =
    "Cita verificada.\n\n## Estado de la gestión\n\n| Acción | Estado |\n|---|---|\n| Registro | Realizado |\n\n**Falta el plazo.**\n\n| Ítem | Cantidad |\n|---|---|\n| Norte | 75 |";
  const render = (agent: "KAI" | "Bob") =>
    renderToStaticMarkup(
      createElement(Messages, {
        agent,
        thread: thread({
          messages: [{ ...message("m", "assistant", 2), text }],
        }),
        pending: null,
        activity: "",
        reply: "",
      }),
    );
  const html = render("KAI");
  expect(html).not.toContain("Estado de la gestión");
  expect(html).not.toContain("Realizado");
  expect(html).toContain("Cita verificada");
  expect(html).toContain("Falta el plazo");
  expect(html).toContain("Norte");
  expect(render("Bob")).not.toContain("Realizado");
  expect(render("Bob")).toContain("Norte");
});
