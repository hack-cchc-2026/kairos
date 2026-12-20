import { expect, test, type Locator, type Page } from "@playwright/test";
import { expectHome, signUp } from "./sign-up";
import { openAccount } from "./workspace";
import { beats } from "../src/app/landing/timeline";

test("visitors can pause the story and sign in without waiting for it", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Pausar/ }).click();
  await expect(
    page.getByRole("button", { name: /Reanudar|Continuar/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("form", { name: "Iniciar sesión" }),
  ).toBeVisible();
  await expect(page.locator("header").getByRole("link")).toHaveCount(0);
});

test("the sign-in page keeps the brand header", async ({ page }) => {
  await page.goto("/login");
  await expect(page.locator("header")).toContainText("Kai/Bob by");
  await expect(page.locator("header img:visible")).toHaveAttribute(
    "alt",
    "Kairos",
  );
});

test("the smallest phone keeps the complete scene in view", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Pausar animación" }),
  ).toBeInViewport({ ratio: 1 });
});

test("the mobile landing page remains readable with reduced motion", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.getByText("Mandantes", { exact: true })).toBeVisible();
  await expect(page.getByText("Proveedores", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /Pausar/ })).toBeHidden();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});

for (const theme of ["light", "dark"]) {
  for (const width of [390, 1440]) {
    test(`the ${theme} header holds only the brand at ${width}px`, async ({
      page,
      baseURL,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page
        .context()
        .addCookies([
          { name: "theme", value: theme, url: new URL("/", baseURL).href },
        ]);
      await page.goto("/");
      const header = page.locator("header");
      const logo = header.locator("img:visible");
      await expect(logo).toHaveCount(1);
      await expect(logo).toHaveJSProperty("naturalWidth", 607);
      await expect(header).toContainText("Kai/Bob by");
      await expect(header).toHaveCSS("height", "56px");
      await expect(header.getByRole("link")).toHaveCount(0);
      await expect(header.getByRole("button")).toHaveCount(0);
    });
  }
}

test("the opening line stays hidden as the promise appears", async ({
  page,
}) => {
  await page.goto("/");
  const heading = page.getByRole("heading", { level: 1 });
  await page.getByRole("button", { name: "Pausar animación" }).click();
  const frames = await heading.evaluate((title) => {
    const copy = title.parentElement;
    if (!copy) throw new Error("Missing landing copy");
    const animations = copy.getAnimations({ subtree: true });
    const words = copy.querySelectorAll(".landing-promise span");
    return [5800, 6200, 6200.001, 6201, 8000, 11000, 15600, 15600.001].map(
      (time) => {
        for (const animation of animations) animation.currentTime = time;
        const visibleWords = Array.from(words).filter(
          (word) => getComputedStyle(word).opacity === "1",
        );
        return {
          heading: Number(getComputedStyle(title).opacity),
          visibleWords: visibleWords.length,
          totalWords: words.length,
        };
      },
    );
  });

  expect(frames[0].heading).toBe(1);
  expect(frames.slice(1).map((frame) => frame.heading)).toEqual(
    Array(7).fill(0),
  );
  expect(frames[2].visibleWords).toBe(0);
  expect(frames[4].visibleWords).toBeGreaterThan(0);
  expect(frames[4].visibleWords).toBeLessThan(frames[4].totalWords);
  expect(frames[5].visibleWords).toBe(frames[5].totalWords);
  expect(frames[7].visibleWords).toBe(frames[7].totalWords);
});

test("the completed story can play again without a page reload", async ({
  page,
}) => {
  await page.goto("/");
  const pause = page.getByRole("button", { name: "Pausar animación" });
  await pause.click();
  await page.getByRole("button", { name: "Reanudar animación" }).click();
  await page.evaluate(() => {
    for (const animation of document.getAnimations()) {
      if (animation.playState === "running") animation.finish();
    }
  });
  const replay = page.getByRole("button", { name: "Repetir animación" });
  const copy = page.locator(".landing-promise");
  await expect(copy).toHaveCSS("opacity", "1");
  const size = await page
    .locator("h1")
    .evaluate((el) => getComputedStyle(el).fontSize);
  await expect(copy).toHaveCSS("font-size", size);
  await replay.click();
  await expect(pause).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveCSS(
    "opacity",
    "1",
  );
});

async function signInCard(page: Page) {
  const form = page.getByRole("form", { name: "Iniciar sesión" });
  await expect(form).toBeInViewport({ ratio: 1 });
  const card = await form.locator("xpath=..").boundingBox();
  if (!card) throw new Error("Missing sign-in card");
  return card;
}

for (const [width, height] of [
  [1920, 1080],
  [1440, 900],
  [1280, 720],
] as const) {
  test(`the sign-in form stays above the characters' faces at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    const card = await signInCard(page);
    const cast = await page.locator(".landing-cast").boundingBox();
    if (!cast) throw new Error("Missing cast");
    expect(Math.abs(card.x + card.width / 2 - width / 2)).toBeLessThan(2);
    expect(card.y + card.height).toBeLessThanOrEqual(
      cast.y + (cast.height * 4) / 32,
    );
    await expect(
      page.getByRole("button", { name: "Pausar animación" }),
    ).toBeInViewport();
  });
}

test("the sign-in form sits in the middle of a phone screen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const card = await signInCard(page);
  expect(Math.abs(card.x + card.width / 2 - 195)).toBeLessThan(2);
  expect(Math.abs(card.y + card.height / 2 - 422)).toBeLessThan(2);
});

const phones = [
  [320, 568],
  [375, 667],
  [390, 844],
  [699, 844],
] as const;

async function lineUnderCard(page: Page, text: string, time: number) {
  await page.evaluate((time) => {
    for (const animation of document.getAnimations()) {
      animation.pause();
      animation.currentTime = time;
    }
  }, time);
  const copy = page.locator(text);
  await expect(copy).toHaveCSS("opacity", "1");
  const bottoms = await copy
    .locator("span")
    .evaluateAll((words) =>
      words.map((word) => word.getBoundingClientRect().bottom),
    );
  const card = await page
    .getByRole("form", { name: "Iniciar sesión" })
    .locator("xpath=..")
    .boundingBox();
  if (!card) throw new Error("Missing sign-in card");
  return { lastLine: Math.max(...bottoms), card: card.y };
}

for (const [width, height] of [...phones, [900, 700]] as const) {
  test(`the sign-in card leaves the whole headline readable at ${width} × ${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await page.getByRole("button", { name: "Pausar animación" }).click();
    for (const [text, time] of [
      ["h1", (beats.promise - 1) * 1000],
      [".landing-promise", beats.end * 1000 - 1],
    ] as const) {
      const { lastLine, card } = await lineUnderCard(page, text, time);
      expect(lastLine, text).toBeLessThanOrEqual(card);
    }
  });
}

for (const [width, height] of phones) {
  for (const path of ["/", "/login"]) {
    test(`every sign-in control on ${path} takes a 44 px touch at ${width} × ${height}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await page.goto(path);
      const heights = (form: Locator) =>
        form
          .locator(
            'input:not([aria-hidden="true"]), button:not([role="radio"]), label[for^="role-"]',
          )
          .evaluateAll((elements) =>
            elements.map((element) => element.getBoundingClientRect().height),
          );
      const signIn = await heights(
        page.getByRole("form", { name: "Iniciar sesión" }),
      );
      await page.getByRole("button", { name: "Crear cuenta" }).click();
      const join = await heights(
        page.getByRole("form", { name: "Crear cuenta" }),
      );
      expect([signIn.length, join.length]).toEqual([4, 7]);
      for (const height of [...signIn, ...join])
        expect(height).toBeGreaterThanOrEqual(44);
    });
  }
}

test("a visitor signs in from the hero without opening another page", async ({
  page,
}) => {
  const password = crypto.randomUUID();
  const email = await signUp(page, "Comprador", "Test", password);
  await openAccount(page);
  await page.getByRole("button", { name: "Salir" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.getByLabel("Correo electrónico").fill(email);
  await page.getByLabel("Contraseña").fill(password);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await expectHome(page);
});
