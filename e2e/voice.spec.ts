import { expect, test, type Locator, type Page } from "@playwright/test";
import { signUp } from "./sign-up";
import {
  clip,
  demoReply,
  fakeMicrophone,
  fakeVoice,
  fakeMini,
  played,
  readProbe,
  roles,
  say,
  testToken,
  thread,
  waitUntilListening,
  watchAudio,
} from "./voice";
import { openAccount, showConversation } from "./workspace";

test.use(fakeMicrophone);

type Agent = (typeof roles)[number]["agent"];

const call = (page: Page, agent: Agent) =>
  page.getByRole("banner").getByRole("button", { name: "Hablar con " + agent });

const voiceAlert = (page: Page) => page.getByRole("banner").getByRole("alert");

const conversationOf = (page: Page) =>
  new URL(page.url()).searchParams.get("id");

async function conversationId(page: Page) {
  await expect.poll(() => conversationOf(page)).not.toBeNull();
  const id = conversationOf(page);
  if (!id) throw new Error("The workspace names no conversation.");
  return id;
}

const turnsOf = (entries: Awaited<ReturnType<typeof thread>>) =>
  entries.map(({ role, text }) => ({ role, text }));

async function answered(page: Page, agent: Agent, count: number) {
  const id = await conversationId(page);
  await expect.poll(async () => (await thread(id)).length).toBe(count);
  const entries = await thread(id);
  await showConversation(page);
  const answer = page
    .getByRole("log")
    .getByRole("group", { name: agent, exact: true })
    .nth(count / 2 - 1);
  const byline = agent + " · ";
  expect(entries[count - 1].text.startsWith(byline)).toBe(true);
  await expect(answer).toBeVisible();
  await expect(answer).toHaveText(entries[count - 1].text.slice(byline.length));
  return { id, entries };
}

async function openFresh(page: Page) {
  await page.goto("/chat?new=voice");
  const message = page.getByLabel("Mensaje");
  await expect(message).toBeEnabled();
  return message;
}

async function send(page: Page, message: Locator, text: string) {
  await message.fill(text);
  await page.getByRole("button", { name: "Enviar", exact: true }).click();
}

function bounds(locator: Locator) {
  return locator.evaluate((element) => {
    const { top, bottom, left, right, height } =
      element.getBoundingClientRect();
    return { top, bottom, left, right, height };
  });
}

async function fitsHeader(page: Page, width: number, control: Locator) {
  await expect(control).toBeVisible();
  const box = await bounds(control);
  expect(box.height).toBeGreaterThanOrEqual(width < 700 ? 44 : 32);
  expect(box.right).toBeLessThanOrEqual(width);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(width);
}

test("/voz asks a signed-out visitor to sign in", async ({ page }) => {
  await page.goto("/voz");
  await expect(page).toHaveURL(/\/login/);
});

async function visibility(page: Page, state: DocumentVisibilityState) {
  // Headless Chromium keeps background pages visible.
  await page.evaluate((visibilityState) => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: visibilityState,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  }, state);
}

test("hiding the tab releases the microphone until another click", async ({
  page,
}) => {
  await watchAudio(page);
  await signUp(page, "Comprador");
  const voice = await fakeVoice(page);
  await openFresh(page);
  await call(page, "KAI").click();
  const socket = await waitUntilListening(voice);

  await visibility(page, "hidden");
  await expect.poll(async () => (await readProbe(page)).stopped).toBe(1);
  await expect.poll(() => socket.closed).toBe(true);
  await visibility(page, "visible");
  await expect(call(page, "KAI")).toBeEnabled();
  expect(voice.tokens).toHaveLength(1);

  await call(page, "KAI").click();
  await waitUntilListening(voice);
  expect(voice.tokens).toHaveLength(2);
});

test("two visible chats cannot capture at the same time", async ({
  page,
  context,
}) => {
  await signUp(page, "Comprador");
  const other = await context.newPage();
  const first = await fakeVoice(page);
  const second = await fakeVoice(other);
  await openFresh(page);
  await openFresh(other);
  await visibility(page, "visible");
  await visibility(other, "visible");
  await call(page, "KAI").click();
  await waitUntilListening(first);

  await call(other, "KAI").click();
  await expect(voiceAlert(other)).toContainText("otra pestaña");
  expect(second.tokens).toHaveLength(0);
  await page.getByRole("button", { name: "Terminar", exact: true }).click();
  await expect.poll(() => first.sockets[0].closed).toBe(true);
  expect(second.tokens).toHaveLength(0);

  await call(other, "KAI").click();
  await waitUntilListening(second);
  expect(second.tokens).toHaveLength(1);
});

async function switchBuyer(page: Page) {
  await page.context().clearCookies();
  const other = await page.context().newPage();
  await signUp(other, "Comprador");
  await other.close();
}

test("a fresh chat rejects another buyer before microphone access", async ({
  page,
}) => {
  await signUp(page, "Comprador");
  await watchAudio(page);
  await openFresh(page);
  await switchBuyer(page);
  const token = page.waitForResponse("**/api/voice/token");
  await call(page, "KAI").click();
  expect((await token).status()).toBe(409);
  await expect(voiceAlert(page)).toContainText("cuenta");
  expect((await readProbe(page)).microphones).toBe(0);
});

test("switching buyers during a call cannot create a chat for the new buyer", async ({
  page,
}) => {
  await signUp(page, "Comprador");
  const voice = await fakeVoice(page);
  await openFresh(page);
  await visibility(page, "visible");
  await call(page, "KAI").click();
  const socket = await waitUntilListening(voice);
  await switchBuyer(page);
  const created = page.waitForResponse("**/api/conversations");
  say(voice, "Una consulta privada");
  expect((await created).status()).toBe(409);
  await expect.poll(() => socket.closed).toBe(true);
  expect(conversationOf(page)).toBeNull();
  expect(await (await page.request.get("/api/conversations")).json()).toEqual(
    [],
  );
});

test("a stale conversation offers a fresh chat before microphone access", async ({
  page,
}) => {
  await signUp(page, "Comprador");
  await watchAudio(page);
  const message = await openFresh(page);
  await send(page, message, "Hola");
  const { id } = await answered(page, "KAI", 2);
  await message.fill("Borrador pendiente");

  await switchBuyer(page);

  const token = page.waitForResponse("**/api/voice/token");
  await call(page, "KAI").click();
  const response = await token;
  expect(response.request().headers()["x-voice-conversation"]).toBe(id);
  expect(response.status()).toBe(404);
  expect((await readProbe(page)).microphones).toBe(0);
  await expect(message).toHaveValue("Borrador pendiente");
  const recovery = voiceAlert(page).getByRole("link", {
    name: "Abrir un chat nuevo",
  });
  const fresh = page.waitForEvent("popup");
  await recovery.click();
  const next = await fresh;
  await expect(next).toHaveURL(/\/chat\?new=voice$/);
  await expect(call(next, "KAI")).toBeEnabled();
  await expect(message).toHaveValue("Borrador pendiente");
  expect(await thread(id)).toHaveLength(2);
});

for (const { role, agent } of roles)
  for (const width of [390, 1440])
    test.describe(`${agent} voice at ${width} px`, () => {
      test.use({ viewport: { width, height: 850 } });

      test("/voz opens a fresh conversation and waits for a click", async ({
        page,
      }) => {
        await signUp(page, role);
        const voice = await fakeVoice(page);
        await page.goto("/voz");
        await fitsHeader(page, width, call(page, agent));
        await expect(page).toHaveURL(/\/chat\?new=voice$/);
        await expect(page.getByLabel("Mensaje")).toBeEnabled();
        await expect(call(page, agent)).toBeEnabled();
        expect(voice.tokens).toEqual([]);
        expect(voice.sockets).toEqual([]);
      });

      test("speech and text share one conversation and each answer is spoken", async ({
        page,
      }) => {
        const first = "¿Qué plazo tiene la entrega?";
        const second = "¿Y cuál es el monto disponible?";
        const typed = "Gracias, sigo por escrito.";
        const answers = [clip(3), clip(1)];
        await watchAudio(page);
        await signUp(page, role);
        const voice = await fakeVoice(page, { speech: answers });
        const message = await openFresh(page);
        if (agent === "KAI") {
          await page.getByRole("button", { name: "Modo oscuro" }).click();
          await expect(page.locator("html")).toHaveClass(/dark/);
        }
        await message.fill(typed);
        expect(voice.tokens).toEqual([]);

        await call(page, agent).click();
        const socket = await waitUntilListening(voice);
        expect(voice.tokens).toEqual([
          { method: "POST", agent: agent.toLowerCase(), body: null },
        ]);
        expect(socket.url.searchParams.get("token")).toBe(testToken);
        expect(socket.url.searchParams.get("model_id")).toBe(
          "scribe_v2_realtime",
        );
        expect(socket.url.searchParams.get("language_code")).toMatch(
          /^(es|spa)$/,
        );
        expect(socket.url.searchParams.get("commit_strategy")).toBe("vad");

        say(voice, first);
        const { id, entries: afterFirst } = await answered(page, agent, 2);
        expect(turnsOf(afterFirst)).toEqual([
          { role: "user", text: first },
          { role: "assistant", text: demoReply(agent, first) },
        ]);
        await expect.poll(() => voice.speech.length).toBe(1);
        const [spoken] = voice.speech;
        expect(spoken.conversationId).toBe(id);
        expect(spoken.method).toBe("POST");
        expect(JSON.parse(spoken.body ?? "null")).toEqual({
          messageId: afterFirst[1].id,
        });

        await expect
          .poll(async () => played(await readProbe(page), answers[0]))
          .toMatchObject({ ended: false, muted: true });
        say(voice, demoReply(agent, first));
        await expect
          .poll(async () => played(await readProbe(page), answers[0]))
          .toMatchObject({ ended: true });

        await expect(async () => {
          if (voice.speech.length < 2) say(voice, second);
          expect(voice.speech).toHaveLength(2);
        }).toPass();
        const { entries: afterSecond } = await answered(page, agent, 4);
        expect(JSON.parse(voice.speech[1].body ?? "null")).toEqual({
          messageId: afterSecond[3].id,
        });
        expect(voice.speech[1].conversationId).toBe(id);
        await expect
          .poll(async () => played(await readProbe(page), answers[1]))
          .toMatchObject({ ended: true });
        await expect(message).toHaveValue(typed);
        expect(voice.tokens).toHaveLength(1);
        expect(voice.sockets).toHaveLength(1);
        expect(await readProbe(page)).toMatchObject({
          microphones: 1,
          stopped: 0,
        });

        await page
          .getByRole("banner")
          .getByRole("button", { name: "Terminar" })
          .click();
        await expect(call(page, agent)).toBeEnabled();
        await expect
          .poll(() => voice.sockets.every((s) => s.closed))
          .toBe(true);
        await expect
          .poll(async () => {
            const { microphones, stopped } = await readProbe(page);
            return microphones > 0 && microphones === stopped;
          })
          .toBe(true);

        await showConversation(page);
        await page.getByRole("button", { name: "Enviar", exact: true }).click();
        const { entries: all } = await answered(page, agent, 6);
        expect(conversationOf(page)).toBe(id);
        expect(turnsOf(all)).toEqual([
          { role: "user", text: first },
          { role: "assistant", text: demoReply(agent, first) },
          { role: "user", text: second },
          { role: "assistant", text: demoReply(agent, second) },
          { role: "user", text: typed },
          { role: "assistant", text: demoReply(agent, typed) },
        ]);
        expect(voice.speech).toHaveLength(2);
        expect(voice.foreign).toEqual([]);
      });
    });

for (const { role, agent } of roles) {
  test(`${agent} starts on the first click and describes speech processing on the button`, async ({
    page,
  }) => {
    await signUp(page, role);
    const voice = await fakeVoice(page);
    await openFresh(page);
    const start = call(page, agent);
    for (const fact of [
      /ElevenLabs transcribe tu voz/,
      /los avances y un resumen/,
      /se guardan en el chat/,
      new RegExp(agent + " puede realizar acciones"),
    ]) {
      await expect(start).toHaveAccessibleDescription(fact);
    }
    expect(voice.tokens).toEqual([]);

    await start.click();
    await waitUntilListening(voice);
    expect(voice.tokens).toHaveLength(1);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const end = page
      .getByRole("banner")
      .getByRole("button", { name: "Terminar", exact: true });
    await expect(end).toBeFocused();
    await expect(end).toHaveAccessibleDescription("Tu turno");

    await end.click();
    await expect(start).toBeFocused();
    await expect(start).toHaveAccessibleDescription(/ElevenLabs/);
  });

  test(`${agent} starts every call with one click, after reload and for another account`, async ({
    page,
  }) => {
    await signUp(page, role);
    const voice = await fakeVoice(page);
    await openFresh(page);
    const talk = async (calls: number) => {
      await call(page, agent).click();
      await waitUntilListening(voice);
      expect(voice.tokens).toHaveLength(calls);
      await page.getByRole("button", { name: "Terminar", exact: true }).click();
      await expect(call(page, agent)).toBeEnabled();
      await expect.poll(() => voice.sockets.every((s) => s.closed)).toBe(true);
    };

    await talk(1);
    await talk(2);
    await page.reload();
    await expect(call(page, agent)).toBeEnabled();
    expect(voice.tokens).toHaveLength(2);
    await talk(3);

    await page.context().clearCookies();
    await signUp(page, role);
    await openFresh(page);
    await expect(call(page, agent)).toBeEnabled();
    expect(voice.tokens).toHaveLength(3);
    await talk(4);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test(`${agent} ignores speech while a typed turn runs`, async ({ page }) => {
    const typed = "¿Qué documentos piden?";
    const spoken = "¿Cuál es la fecha de cierre?";
    await signUp(page, role);
    const voice = await fakeVoice(page);
    const message = await openFresh(page);
    await call(page, agent).click();
    await waitUntilListening(voice);

    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let turns = 0;
    await page.route("**/api/conversations/*/turns", async (route) => {
      turns += 1;
      if (turns === 1) await held;
      await route.fallback();
    });
    await send(page, message, typed);
    await expect.poll(() => turns).toBe(1);
    say(voice, "Esto no debe enviarse.");
    release();
    await answered(page, agent, 2);

    await expect(async () => {
      if (turns < 2) say(voice, spoken);
      expect(turns).toBe(2);
    }).toPass();
    const { entries } = await answered(page, agent, 4);
    expect(turnsOf(entries)).toEqual([
      { role: "user", text: typed },
      { role: "assistant", text: demoReply(agent, typed) },
      { role: "user", text: spoken },
      { role: "assistant", text: demoReply(agent, spoken) },
    ]);
  });

  test(`${agent} keeps the answer in the chat when it cannot be spoken`, async ({
    page,
  }) => {
    const question = "¿Hay visita a terreno?";
    await signUp(page, role);
    let turns = 0;
    page.on("request", (request) => {
      if (request.method() === "POST" && request.url().endsWith("/turns"))
        turns += 1;
    });
    const voice = await fakeVoice(page, {
      speech: (route) => route.fulfill({ status: 503 }),
    });
    await openFresh(page);
    await call(page, agent).click();
    await waitUntilListening(voice);

    say(voice, question);
    const { entries } = await answered(page, agent, 2);
    expect(turnsOf(entries)).toEqual([
      { role: "user", text: question },
      { role: "assistant", text: demoReply(agent, question) },
    ]);
    await expect(voiceAlert(page)).toBeVisible();
    expect(voice.speech.length).toBeGreaterThan(0);
    expect(turns).toBe(1);
  });

  test(`${agent} explains a refused voice service and the chat still works`, async ({
    page,
  }) => {
    const draft = "¿Cuándo es la apertura?";
    await signUp(page, role);
    const voice = await fakeVoice(page, {
      token: (route) => route.fulfill({ status: 503 }),
    });
    const message = await openFresh(page);
    await message.fill(draft);
    await call(page, agent).click();

    await expect(voiceAlert(page)).toContainText(
      `La voz de ${agent} no está disponible`,
    );
    await expect(call(page, agent)).toBeEnabled();
    await expect(message).toHaveValue(draft);
    expect(voice.sockets).toEqual([]);

    await page.getByRole("button", { name: "Enviar", exact: true }).click();
    const { entries } = await answered(page, agent, 2);
    expect(turnsOf(entries)).toEqual([
      { role: "user", text: draft },
      { role: "assistant", text: demoReply(agent, draft) },
    ]);
  });

  for (const [status, problem] of [
    [403, `Inicia sesión con una cuenta de ${role} para hablar con ${agent}.`],
    [429, `La voz de ${agent} está ocupada.`],
  ] as const)
    test(`${agent} explains a ${status} from the voice service`, async ({
      page,
    }) => {
      await signUp(page, role);
      const voice = await fakeVoice(page, {
        token: (route) => route.fulfill({ status }),
      });
      await openFresh(page);
      await call(page, agent).click();

      await expect(voiceAlert(page)).toContainText(problem);
      await expect(call(page, agent)).toBeEnabled();
      expect(voice.sockets).toEqual([]);
    });

  test(`${agent} explains a blocked microphone and retries on the next click`, async ({
    page,
  }) => {
    await page.addInitScript(() => {
      MediaDevices.prototype.getUserMedia = () =>
        Promise.reject(
          new DOMException("Permission denied", "NotAllowedError"),
        );
    });
    await signUp(page, role);
    const voice = await fakeVoice(page);
    await openFresh(page);
    await call(page, agent).click();

    await expect(voiceAlert(page)).toContainText("micrófono");
    await expect(call(page, agent)).toBeEnabled();
    await expect
      .poll(() => voice.sockets.every((socket) => socket.closed))
      .toBe(true);
    expect(voice.speech).toHaveLength(0);
    expect(voice.tokens).toHaveLength(1);

    await page
      .getByRole("banner")
      .getByRole("button", { name: "Cerrar aviso" })
      .click();
    await expect(voiceAlert(page)).toHaveCount(0);
    await expect(call(page, agent)).toBeFocused();
    await call(page, agent).click();
    await expect.poll(() => voice.tokens.length).toBe(2);
    await expect(voiceAlert(page)).toContainText("micrófono");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test(`${agent} reports a lost transcription and can start again`, async ({
    page,
  }) => {
    await signUp(page, role);
    const voice = await fakeVoice(page);
    await openFresh(page);
    await call(page, agent).click();
    const socket = await waitUntilListening(voice);

    socket.send({ message_type: "auth_error", error: "Token expired" });
    await socket.close();
    await expect(voiceAlert(page)).toBeVisible();
    await expect(call(page, agent)).toBeEnabled();

    await call(page, agent).click();
    await expect.poll(() => voice.sockets.length).toBe(2);
    await waitUntilListening(voice);
  });

  test(`${agent} cancels a pending start and stops listening when the conversation closes`, async ({
    page,
  }) => {
    await watchAudio(page);
    await signUp(page, role);
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let calls = 0;
    const voice = await fakeVoice(page, {
      token: async (route) => {
        calls += 1;
        if (calls === 1) await held;
        await route
          .fulfill({ json: { token: testToken } })
          .catch(() => undefined);
      },
    });
    await openFresh(page);
    await call(page, agent).click();
    await page
      .getByRole("banner")
      .getByRole("button", { name: "Cancelar" })
      .click();
    await expect(call(page, agent)).toBeEnabled();
    release();
    await expect(voiceAlert(page)).toHaveCount(0);
    expect(voice.sockets.filter((socket) => !socket.closed)).toEqual([]);

    await call(page, agent).click();
    await waitUntilListening(voice);
    await openAccount(page);
    await page.getByRole("button", { name: "Nuevo chat" }).click();
    await expect(page.getByLabel("Mensaje")).toBeEnabled();
    await expect.poll(() => voice.sockets.every((s) => s.closed)).toBe(true);
    await expect
      .poll(async () => {
        const { microphones, stopped } = await readProbe(page);
        return microphones > 0 && microphones === stopped;
      })
      .toBe(true);
  });
}

test("Bob stays available during a slow turn and keeps the next instruction in the same chat", async ({
  page,
}) => {
  await watchAudio(page);
  await signUp(page, "Proveedor");
  const mini = await fakeMini(page);
  const first = Promise.withResolvers<void>();
  const turns: string[] = [];
  await page.route("**/api/conversations/*/turns", async (route) => {
    turns.push(route.request().url());
    if (turns.length === 1) await first.promise;
    await route.fallback();
  });
  await openFresh(page);
  await call(page, "Bob").click();
  await expect.poll(() => mini.contexts.length).toBeGreaterThan(0);
  const question = "¿Qué falta de mi parte?";
  const next = "Revisa también los precios";
  const listening = page
    .getByRole("banner")
    .getByText("Sigo trabajando. Te escucho");
  mini.say(question);
  await expect(listening).toBeAttached();
  await expect.poll(() => turns.length).toBe(1);
  mini.speak();
  await expect
    .poll(async () =>
      (await readProbe(page)).playback.some(
        (entry) => !entry.muted && entry.seconds === 0.5,
      ),
    )
    .toBe(true);
  mini.say("Bob, ¿cómo vas?");
  mini.say(next);
  await expect.poll(() => mini.contexts.at(-1)).toContain("en espera");
  expect(turns).toHaveLength(1);
  first.resolve();
  await expect.poll(() => turns.length).toBe(2);
  const { entries } = await answered(page, "Bob", 4);
  expect(turnsOf(entries)).toEqual([
    { role: "user", text: question },
    { role: "assistant", text: demoReply("Bob", question) },
    { role: "user", text: next },
    { role: "assistant", text: demoReply("Bob", next) },
  ]);
  expect(turns).toEqual([turns[0], turns[0]]);
  await expect
    .poll(() =>
      mini.messages.filter((message) => message.includes("Resultado guardado")),
    )
    .toHaveLength(2);
  expect(mini.messages.at(-1)).toContain("Elige una licitación");
  await page.getByRole("button", { name: "Terminar", exact: true }).click();
  await expect
    .poll(async () => (await readProbe(page)).stopped)
    .toBeGreaterThan(0);
});
