// Runs one live turn per agent against a running app with AGENT_MODE=live.
// Each agent must find a clause by its text in a 150-page PDF and cite its page.
import "dotenv/config";
import assert from "node:assert/strict";
import { test } from "node:test";
import { pdf } from "./pdf.mjs";

const origin = process.env.BETTER_AUTH_URL;
const clausePage = 117;
const clause =
  "La garantía de fiel cumplimiento se entrega en boleta bancaria por el 7,5% del monto adjudicado.";
const filler = [
  "Las bases administrativas regulan el servicio de limpieza de quebradas.",
  "La garantía de seriedad de la oferta se presenta antes del cierre.",
  "El cronograma considera visitas a terreno y consultas en el foro.",
  "Los oferentes acreditan experiencia y maquinaria disponible.",
];
const pages = Array.from({ length: 150 }, (_, i) =>
  i + 1 === clausePage
    ? "Cláusula 41. " + clause
    : "Página " + (i + 1) + ". " + filler[i % filler.length],
);

async function account(role) {
  let cookie = "";
  async function call(path, body) {
    const multipart = body instanceof FormData;
    const headers = new Headers({ origin, cookie });
    if (body && !multipart) headers.set("Content-Type", "application/json");
    const response = await fetch(origin + path, {
      method: body ? "POST" : "GET",
      headers,
      body: multipart ? body : JSON.stringify(body),
    });
    if (response.headers.getSetCookie().length)
      cookie = response.headers
        .getSetCookie()
        .map((v) => v.split(";")[0])
        .join("; ");
    assert.ok(response.ok, path + " " + response.status);
    return response;
  }
  await call("/api/auth/sign-up/email", {
    email: crypto.randomUUID() + "@example.com",
    name: "Live check",
    password: crypto.randomUUID(),
    role,
  });
  return call;
}

for (const [role, agent] of [
  ["buyer", "kai"],
  ["supplier", "bob"],
])
  test(agent + " finds a clause by its text in a 150-page PDF", async () => {
    const call = await account(role);
    const { id } = await (await call("/api/conversations", {})).json();
    const turn = new FormData();
    turn.set(
      "text",
      "Buscá en el PDF adjunto la cláusula «garantía de fiel cumplimiento mediante boleta del banco» y citá la página exacta.",
    );
    turn.set("requestId", crypto.randomUUID());
    turn.append(
      "files",
      new Blob([pdf(pages)], { type: "application/pdf" }),
      "bases-150.pdf",
    );
    const stream = await (
      await call("/api/conversations/" + id + "/turns", turn)
    ).text();
    const runId = stream.match(/"runId":"([^"]+)"/)?.[1];
    console.log(agent + ".turn run ID for PostHog: " + runId);
    assert.match(stream, /event: completed/, stream.slice(-500));
    const thread = await (await call("/api/conversations/" + id)).json();
    const sources = thread.messages[1].sources;
    assert.ok(
      sources.some((s) => s.page === clausePage && s.name === "bases-150.pdf"),
      JSON.stringify(sources),
    );
  });
