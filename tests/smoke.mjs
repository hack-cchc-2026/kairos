import "dotenv/config";
import assert from "node:assert/strict";
import { test } from "node:test";
const origin = process.env.BETTER_AUTH_URL;
function client(role) {
  let cookie = "";
  const credentials = {
    email: crypto.randomUUID() + "@example.com",
    name: "Tester",
    password: crypto.randomUUID(),
    role,
  };
  async function call(path, body, status = 200) {
    const multipart = body instanceof FormData;
    const headers = new Headers({ origin, cookie });
    if (body && !multipart) headers.set("Content-Type", "application/json");
    const r = await fetch(origin + path, {
      method: body ? "POST" : "GET",
      headers,
      body: multipart ? body : JSON.stringify(body),
      redirect: "manual",
    });
    // Better Auth rate-limits sign-up and sign-in. Wait instead of failing.
    if (r.status === 429 && status !== 429) {
      const seconds = Number(r.headers.get("x-retry-after") ?? 10);
      await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
      return call(path, body, status);
    }
    if (r.headers.getSetCookie().length)
      cookie = r.headers
        .getSetCookie()
        .map((v) => v.split(";")[0])
        .join("; ");
    assert.equal(r.status, status, path);
    return r;
  }
  return {
    call,
    credentials,
    signup: () => call("/api/auth/sign-up/email", credentials),
    login: () => call("/api/auth/sign-in/email", credentials),
  };
}
async function turn(user, text) {
  const { id } = await (await user.call("/api/conversations", {}, 201)).json();
  const body = new FormData();
  body.set("text", text);
  body.set("requestId", crypto.randomUUID());
  const path = "/api/conversations/" + id;
  assert.match(
    await (await user.call(path + "/turns", body)).text(),
    /event: completed/,
  );
  return {
    path,
    text: (await (await user.call(path)).json()).messages[1].text,
  };
}
const reply = async (user, text) => (await turn(user, text)).text;
test("each account role talks with its own agent and keeps its role", async () => {
  const buyer = client("buyer"),
    supplier = client("supplier");
  const signup = "/api/auth/sign-up/email";
  for (const [role, code] of [
    [undefined, "MISSING_FIELD"],
    ["admin", "VALIDATION_ERROR"],
  ]) {
    const invalid = client(role);
    const response = await invalid.call(signup, invalid.credentials, 400);
    assert.equal((await response.json()).code, code);
    assert.equal(response.headers.getSetCookie().length, 0);
  }
  await buyer.signup();
  await supplier.signup();
  assert.equal(await reply(buyer, "Hola"), "KAI · Modo de prueba · Hola");
  // Bob waits for the person to choose a tender and evaluates none before.
  const unchosen = await turn(supplier, "Hola");
  assert.equal(
    unchosen.text,
    "Bob · Modo de prueba · Elige una licitación en «Licitaciones publicadas» para que la evalúe. Sin tu elección no evalúo ninguna.",
  );
  assert.equal(
    await (await supplier.call(unchosen.path + "/offer")).json(),
    null,
  );
  for (const user of [buyer, supplier]) {
    const { path, text } = await turn(user, "Genera un documento editable");
    assert.equal(text, "Borrador de prueba guardado.");
    const { artifact } = await (await user.call(path)).json();
    assert.equal(
      artifact.document.dataStream,
      "Genera un documento editable\r\n",
    );
  }
  await buyer.call("/api/auth/update-user", { role: "supplier" }, 400);
  await buyer.call("/api/auth/update-user", { name: "Abastecimiento" });
  assert.match(await reply(buyer, "Sigo"), /^KAI · /);
  const session = await (await buyer.call("/api/auth/get-session")).json();
  assert.equal(session.user.role, "buyer");
});
test("public entry, account isolation, file, replay, draft conflict and login persistence", async () => {
  const a = client("buyer"),
    b = client("supplier");
  assert.match(await (await a.call("/")).text(), /Iniciar sesión/);
  const api = "/api/conversations";
  await a.call(api, undefined, 401);
  await a.call("/api/memory", undefined, 401);
  await a.signup();
  await b.signup();
  const memory = "/api/memory";
  const prefs = { enabled: true, notes: "Use metric" };
  const blank = { enabled: false, notes: "" };
  assert.deepEqual(await (await a.call(memory)).json(), blank);
  await a.call(memory, { ...prefs, userId: "other" }, 400);
  await a.call(memory, prefs);
  assert.deepEqual(await (await b.call(memory)).json(), blank);
  await b.call(memory, { enabled: true, notes: "other" });
  assert.deepEqual(await (await a.call(memory)).json(), prefs);
  const { id } = await (await a.call(api, {}, 201)).json();
  const path = api + "/" + id;
  await b.call(path, undefined, 404);
  const turn = new FormData();
  turn.set("text", "Creá un borrador");
  turn.set("requestId", crypto.randomUUID());
  turn.append(
    "files",
    new Blob(["Sala Norte"], { type: "text/plain" }),
    "nota.txt",
  );
  await b.call(path + "/turns", turn, 404);
  const stream = await (await a.call(path + "/turns", turn)).text();
  assert.match(stream, /event: activity/);
  assert.match(stream, /event: delta/);
  assert.match(stream, /event: completed/);
  assert.equal(
    (await (await a.call(path + "/turns", turn)).json()).status,
    "completed",
  );
  const state = await (await a.call(path)).json();
  assert.equal(state.messages.length, 2);
  assert.equal(state.messages[1].sources[0].quote, "Sala Norte");
  assert.equal(state.artifact.revision, 1);
  assert.equal(state.artifact.document.dataStream, "Sala Norte\r\n");
  assert.equal(state.artifact.body, undefined);
  const revision =
    path + "/artifacts/" + state.artifact.documentId + "/revisions";
  // A Univer Docs body as the editor saves it: one bold paragraph.
  const document = {
    dataStream: "Updated\r\n",
    paragraphs: [{ startIndex: 7, paragraphId: "para_1" }],
    sectionBreaks: [{ startIndex: 8, sectionId: "section_1" }],
    textRuns: [{ st: 0, ed: 7, ts: { bl: 1 } }],
  };
  const edit = { title: "New", document, baseRevision: 1 };
  await a.call(
    revision,
    { title: "New", body: "Updated", baseRevision: 1 },
    400,
  );
  await b.call(revision, edit, 404);
  await a.call(revision, edit, 201);
  await a.call(revision, edit, 409);
  await a.call("/api/auth/sign-out", {});
  await a.call(path, undefined, 401);
  await a.login();
  assert.deepEqual(await (await a.call(memory)).json(), prefs);
  await a.call(memory, { ...prefs, enabled: false });
  assert.deepEqual(await (await a.call(memory)).json(), {
    ...prefs,
    enabled: false,
  });
  await a.call(memory, blank);
  assert.deepEqual(await (await a.call(memory)).json(), blank);
  const separate = await (await a.call(api, {}, 201)).json();
  const chat = api + "/" + separate.id;
  for (let i = 1; i <= 11; i++) {
    const payload = new FormData();
    payload.set("text", "note-" + i + "!");
    payload.set("requestId", crypto.randomUUID());
    assert.match(
      await (await a.call(chat + "/turns", payload)).text(),
      /event: completed/,
    );
    if (i === 9) assert.equal((await (await a.call(chat)).json()).summary, "");
  }
  const saved = await (await a.call(chat)).json();
  assert.equal(saved.messages.length, 22);
  assert.match(saved.summary, /user: note-1!/);
  assert.match(saved.summary, /user: note-2!/);
  assert.doesNotMatch(saved.summary, /note-3!/);
  assert.equal((await (await a.call(path)).json()).summary, "");
  await b.call(chat, undefined, 404);
  assert.deepEqual(
    (await (await a.call(path)).json()).artifact.document,
    document,
  );
});
