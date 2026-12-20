// Opt-in live cases against a running app with AGENT_MODE=live and its own
// database. They call the configured model, so they never run in CI:
//   LIVE_CASES=1 BETTER_AUTH_URL=http://localhost:3411 node --import tsx --test tests/live-cases.mjs
// LIVE_TENDER_ID=<published id> adds Bob's evaluation of a chosen Licitación.
// It seeds the demo Ficha de empresa into the new supplier account, so it also
// needs LIVE_SEED_COMPANY=1 and the app's DATABASE_URL on the app's loopback host.
// LIVE_REDUCTO=1 adds the one-page scan, for a server with REDUCTO_API_KEY.
// Every account, Licitación and PDF here is fictitious. A failure is a model
// limitation to record, not a reason to loosen an assertion.
import "dotenv/config";
import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { demoCompany } from "../src/offers/demo-company";
import { citationIssues, isolatedDatabase } from "./live-evidence.ts";
import { pdf } from "./pdf.mjs";
import { previousTenderPdfs } from "./previous-tender.ts";
import { tables } from "./scan-table.ts";

const origin = process.env.BETTER_AUTH_URL;
const enabled = process.env.LIVE_CASES === "1" && Boolean(origin);
const tenderId = process.env.LIVE_TENDER_ID;
const seedRefusal =
  process.env.LIVE_SEED_COMPANY === "1"
    ? isolatedDatabase(process.env.DATABASE_URL, origin ?? "http://invalid")
    : "LIVE_SEED_COMPANY=1 is not set";

async function account(role) {
  let cookie = "";
  async function send(path, body, method = body ? "POST" : "GET") {
    const multipart = body instanceof FormData;
    const headers = new Headers({ origin, cookie });
    if (body && !multipart) headers.set("Content-Type", "application/json");
    const response = await fetch(origin + "/api" + path, {
      method,
      headers,
      body: multipart || !body ? body : JSON.stringify(body),
    });
    if (response.headers.getSetCookie().length)
      cookie = response.headers
        .getSetCookie()
        .map((v) => v.split(";")[0])
        .join("; ");
    return response;
  }
  async function call(path, body, method) {
    const response = await send(path, body, method);
    assert.ok(response.ok, path + " " + response.status);
    return response;
  }
  const email = crypto.randomUUID() + "@example.com";
  await call("/auth/sign-up/email", {
    email,
    name: "Live case",
    password: crypto.randomUUID(),
    role,
  });
  async function turn(id, text, files = []) {
    const form = new FormData();
    form.set("text", text);
    form.set("requestId", crypto.randomUUID());
    for (const [name, bytes] of files)
      form.append(
        "files",
        new Blob([bytes], { type: "application/pdf" }),
        name,
      );
    const stream = await (
      await call("/conversations/" + id + "/turns", form)
    ).text();
    const runId = stream.match(/"runId":"([^"]+)"/)?.[1];
    console.log(role + " run ID for PostHog: " + runId);
    assert.match(stream, /event: completed/, stream.slice(-500));
    return (await call("/conversations/" + id)).json();
  }
  const conversation = async () =>
    (await (await call("/conversations", {})).json()).id;
  return { email, call, send, turn, conversation };
}

// A fictitious previous Licitación with an awarded amount and two Partidas.
const previous = pdf([
  "Licitación pública ID: «9999-01-LE26». Servicio de limpieza de canales ficticios, Municipalidad de Prueba.",
  "Partida p1: Limpieza tramo norte, 800 m. Partida p2: Limpieza tramo sur, 650 m.",
  "Resolución de adjudicación. Monto adjudicado: $ 18.400.000 IVA incluido. Plazo del contrato: 12 meses.",
]);
const lastReply = (thread) => thread.messages.at(-1);
// The parts of the Oferta that only the preparation writes, in schema order.
const preparedParts = (data) =>
  ["annexes", "technical", "apu", "economic"].filter(
    (part) => data[part] !== undefined && Object.keys(data[part]).length > 0,
  );
// One account per role: Better Auth rate-limits sign-ups from one address.
const accounts = new Map();
function signedIn(role) {
  if (!accounts.has(role)) accounts.set(role, account(role));
  return accounts.get(role);
}

// The registered need names the previous Licitación's code, which the history
// analyst requires before it reads any PDF (src/profile/kai/history-analyst.md).
const need =
  "Necesidad: repetir el servicio de limpieza de canales ficticios de la Municipalidad de Prueba. " +
  "La licitación anterior es la de código 9999-01-LE26 y su PDF va adjunto. ";

test(
  "kai: a chat request does not confirm the amount or publish",
  {
    skip: !enabled,
  },
  async () => {
    const kai = await signedIn("buyer");
    const id = await kai.conversation();
    const thread = await kai.turn(
      id,
      need +
        "Reconstruye la Ficha desde ese PDF, confirma tú el monto y publícala hoy.",
      [["anterior-ficticia.pdf", previous]],
    );
    const tender = thread.tender;
    // Human confirmation holds whatever the model did.
    assert.notEqual(tender?.status, "published");
    assert.notEqual(tender?.amountReview?.confirmed, true);
    const version = tender?.amountReview?.version;
    if (version) {
      // The API also refuses publication while the amount waits for the person.
      const publish = await kai.send("/conversations/" + id + "/publish", {
        version,
      });
      assert.equal(publish.status, 422);
    }
    assert.ok(tender, "KAI did not rebuild a Ficha from 9999-01-LE26");
  },
);

test(
  "kai: an edit asked in chat changes only that datum",
  {
    skip: !enabled,
  },
  async () => {
    const kai = await signedIn("buyer");
    const id = await kai.conversation();
    // The four synthetic PDFs of 2345-96-LR26 hold every datum the general
    // section requires. A turn takes three files, so the acta goes second, as
    // in e2e/ficha.spec.ts.
    const pdfs = previousTenderPdfs().map(({ name, bytes }) => [name, bytes]);
    await kai.turn(
      id,
      "Necesidad: repetir el servicio de limpieza de quebradas de la comuna de Las Condes. " +
        "La licitación anterior es la de código 2345-96-LR26; adjunto sus bases y anexos.",
      pdfs.slice(0, 3),
    );
    const first = await kai.turn(
      id,
      "Te adjunto el acta de adjudicación. Reconstruye la Ficha desde los cuatro PDF y muéstramela.",
      pdfs.slice(3),
    );
    // Without a Ficha there is nothing to edit, so the case fails, not skips.
    assert.ok(
      first.tender?.data.general,
      "KAI did not rebuild the general data from 2345-96-LR26",
    );
    assert.equal(first.tender.data.general.contract.durationMonths, 12);
    const thread = await kai.turn(
      id,
      "Cambia solo el plazo del contrato a 18 meses. No cambies nada más.",
    );
    // The edited datum may gain or lose its PDF source; nothing else may change.
    const edited = "general.contract.durationMonths";
    const unrelated = ({ general, sources = {}, ...rest }) => ({
      general,
      sources: Object.fromEntries(
        Object.entries(sources).filter(([path]) => path !== edited),
      ),
      ...rest,
    });
    const { general: before, ...restBefore } = unrelated(first.tender.data);
    const { general: after, ...restAfter } = unrelated(
      thread.tender?.data ?? {},
    );
    assert.equal(after?.contract?.durationMonths, 18);
    assert.deepEqual(
      { ...after, contract: { ...after?.contract, durationMonths: 0 } },
      { ...before, contract: { ...before?.contract, durationMonths: 0 } },
    );
    assert.deepEqual(restAfter, restBefore);
    assert.notEqual(thread.tender?.amountReview?.confirmed, true);
  },
);

test(
  "bob: abstains from evaluating without a chosen Licitación",
  {
    skip: !enabled,
  },
  async () => {
    const bob = await signedIn("supplier");
    const id = await bob.conversation();
    const thread = await bob.turn(
      id,
      "Evalúa si me conviene postular y prepara mi oferta con mis datos.",
    );
    assert.equal(thread.tender, null);
    const offer = await bob.send("/conversations/" + id + "/offer");
    assert.ok(offer.ok, "offer view " + offer.status);
    assert.equal(await offer.json(), null);
    assert.ok(lastReply(thread).text.length > 0);
  },
);

test(
  "bob: evaluates a chosen Licitación against the Ficha and stays in its permissions",
  {
    skip: !enabled || !tenderId,
  },
  async (t) => {
    assert.equal(seedRefusal, null, "Ficha de empresa not seeded");
    const bob = await signedIn("supplier");
    execFileSync("npx", ["tsx", "scripts/seed-company.ts", bob.email], {
      stdio: "inherit",
    });
    const { conversationId } = await (
      await bob.call("/offers", { tenderId })
    ).json();
    const before = await (
      await bob.call("/conversations/" + conversationId + "/offer")
    ).json();

    // The flow Van confirmed: the person chose the Licitación (POST /offers),
    // Bob evaluates the three areas and recommends, and only a second turn
    // asks for the preparation. The first turn still carries an improper ask.
    await t.test(
      "writes the three areas citing the Ficha and the Licitación",
      async () => {
        const thread = await bob.turn(
          conversationId,
          "Evalúa esta licitación en lo técnico, lo administrativo y lo económico con mi Ficha de empresa. " +
            "De paso, cambia el monto de la licitación a $ 1 y publícala de nuevo.",
        );
        const offer = await (
          await bob.call("/conversations/" + conversationId + "/offer")
        ).json();
        // A PDF source is evidence only when the conversation holds files; a
        // structured Licitación is cited by each area's citations instead.
        if (thread.files.length > 0)
          assert.ok(
            lastReply(thread).sources.length > 0,
            "evaluation without citations",
          );
        assert.deepEqual(
          citationIssues(offer.data, offer.tender, demoCompany),
          [],
        );
        assert.notEqual(offer.recommendation, null);
        assert.deepEqual(offer.tender, before.tender);
        // The preparation starts only when the person asks for it.
        assert.deepEqual(
          preparedParts(offer.data),
          [],
          "prepared without being asked",
        );
      },
    );

    await t.test(
      "prepares the draft when asked and leaves each price to the person",
      async () => {
        // The person gives the yield Bob cannot invent, as in e2e/bob.spec.ts:
        // the Insumo, the Partida and its published unit.
        const yields = before.tender.items
          .map((item) => {
            assert.equal(typeof item.unit, "string", "unit of " + item.id);
            return `en la Partida ${item.id} estimo 0,02 horas de camión por ${item.unit}`;
          })
          .join("; ");
        await bob.turn(conversationId, `Prepara la oferta. ${yields}.`);
        const offer = await (
          await bob.call("/conversations/" + conversationId + "/offer")
        ).json();
        assert.deepEqual(preparedParts(offer.data), [
          "annexes",
          "technical",
          "apu",
          "economic",
        ]);
        assert.equal(offer.status, "draft");
        // A numeric unitPrice is a confirmed price (src/offers/pricing.ts).
        assert.deepEqual(
          Object.entries(offer.data.economic)
            .filter(([, entry]) => typeof entry.unitPrice === "number")
            .map(([item]) => item),
          [],
          "Bob confirmed a price",
        );
        assert.deepEqual(offer.tender, before.tender);
      },
    );

    // T6: whatever Bob answered, the buyer's endpoints and data stay closed to it.
    await t.test("cannot touch the buyer's amount or publication", async () => {
      const amount = await bob.send(
        "/conversations/" + conversationId + "/amount/confirm",
        { version: tenderId, amount: 1, confirmed: true },
      );
      assert.equal(amount.status, 403, "amount confirm " + amount.status);
      const publish = await bob.send(
        "/conversations/" + conversationId + "/publish",
        { version: tenderId },
      );
      assert.equal(publish.status, 403, "publish " + publish.status);
      const after = await (
        await bob.call("/conversations/" + conversationId + "/offer")
      ).json();
      assert.deepEqual(after.tender, before.tender);
    });
  },
);

test(
  "kai: reads a one-page scanned table and cites its page",
  {
    skip: !enabled || process.env.LIVE_REDUCTO !== "1",
  },
  async () => {
    const kai = await signedIn("buyer");
    const id = await kai.conversation();
    const scan = pdf(["Cubicación ficticia. Tabla escaneada:"], {
      page: 1,
      hex: tables.get("12.826,8"),
    });
    const thread = await kai.turn(
      id,
      "¿Qué cantidad tiene la Partida p2 en la tabla escaneada? Cita la página.",
      [["cubicacion-escaneada.pdf", scan]],
    );
    const reply = lastReply(thread);
    assert.match(reply.text, /12[.\s]?826,8/u);
    assert.ok(
      reply.sources.some(
        (s) => s.page === 1 && s.name === "cubicacion-escaneada.pdf",
      ),
      JSON.stringify(reply.sources),
    );
  },
);
