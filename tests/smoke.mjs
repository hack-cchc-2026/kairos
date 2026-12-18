import "dotenv/config";
import assert from "node:assert/strict";
import { test } from "node:test";
const origin = process.env.BETTER_AUTH_URL;
function client() {
  let cookie = "";
  const credentials = {
    email: crypto.randomUUID() + "@example.com",
    name: "Tester",
    password: crypto.randomUUID(),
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
    signup: () => call("/api/auth/sign-up/email", credentials),
    login: () => call("/api/auth/sign-in/email", credentials),
  };
}
test("public entry, account isolation, file, replay, draft conflict and login persistence", async () => {
  const a = client(),
    b = client();
  assert.match(await (await a.call("/")).text(), /Iniciar sesión/);
  const api = "/api/conversations";
  await a.call(api, undefined, 401);
  await a.signup();
  await b.signup();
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
  const revision =
    path + "/artifacts/" + state.artifact.documentId + "/revisions";
  const edit = { title: "New", body: "Updated", baseRevision: 1 };
  await b.call(revision, edit, 404);
  await a.call(revision, edit, 201);
  await a.call(revision, edit, 409);
  await a.call("/api/auth/sign-out", {});
  await a.call(path, undefined, 401);
  await a.login();
  assert.equal((await (await a.call(path)).json()).artifact.body, "Updated");
});
