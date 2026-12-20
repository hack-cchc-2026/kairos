import { expect, test, type Locator } from "@playwright/test";
import { eq } from "drizzle-orm";
import { user } from "../src/server/auth-schema";
import { db } from "../src/server/db";
import { seedTechnical } from "../tests/technical-setup";
import { signUp } from "./sign-up";

const plan = "Plan y documentos";

// Each control of the tree answers the keyboard: Enter on a stage folds its
// steps, Enter on a document opens it. The documents sit under their own
// heading, apart from the plan.
async function operate(tree: Locator) {
  await expect(
    tree.getByRole("heading", { name: /^Plan de trabajo \d+ de \d+$/ }),
  ).toBeVisible();
  await expect(
    tree.getByRole("heading", { name: /^Documentos de la licitación\s*\d*$/ }),
  ).toBeVisible();
  await expect(
    tree.getByText("1 adjunto procesado", { exact: false }),
  ).toBeVisible();
  await expect(
    tree.getByRole("button", { name: "Validar antecedentes · Por revisar" }),
  ).toBeVisible();
  const toggle = tree.getByRole("button", {
    name: "Revisar bases · Paso actual",
  });
  await expect(
    tree.getByText(
      "Faltan las Bases administrativas. Pide a KAI que las prepare.",
    ),
  ).toBeVisible();
  await expect(toggle.locator("svg").first()).toHaveCSS(
    "animation-name",
    "none",
  );
  const expanded = await toggle.getAttribute("aria-expanded");
  await toggle.focus();
  await toggle.press("Enter");
  await expect(toggle).not.toHaveAttribute("aria-expanded", expanded ?? "");
  await toggle.press("Enter");
  await expect(toggle).toHaveAttribute("aria-expanded", expanded ?? "");
}

test.describe("tree 1440", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test("a buyer opens the Bases técnicas from the tree beside the workspace", async ({
    page,
  }) => {
    const email = await signUp(page, "Comprador");
    const [account] = await db.select().from(user).where(eq(user.email, email));
    const { conversation } = await seedTechnical(account.id);
    await page.goto("/chat?id=" + conversation.id);
    await expect(page.getByLabel("Mensaje")).toBeEnabled();
    const tree = page.getByRole("complementary", { name: plan });
    await operate(tree);
    const document = tree.getByRole("button", {
      name: "Bases técnicas",
      exact: true,
    });
    await document.focus();
    await document.press("Enter");
    await expect(
      page.getByRole("tab", { name: "Bases técnicas" }),
    ).toHaveAttribute("aria-selected", "true");
    await expect(
      page.getByRole("heading", {
        name: "Bases técnicas",
        exact: true,
        level: 1,
      }),
    ).toBeVisible();
    await expect(document).toHaveAttribute("aria-current", "true");

    // The header folds the column away and brings it back.
    await page.getByRole("button", { name: plan }).click();
    await expect(tree).toBeHidden();
    await page.getByRole("button", { name: plan }).click();
    await expect(tree).toBeVisible();

    await page.getByRole("button", { name: "Ampliar documento" }).click();
    await expect(tree).toBeHidden();
    const menu = page.getByRole("button", { name: plan });
    await expect(menu).toHaveAttribute("aria-expanded", "false");
    await menu.press("Enter");
    await expect(tree).toBeVisible();
    await expect(menu).toHaveAttribute("aria-expanded", "true");

    // The account is reachable from the left navigation.
    await tree.getByRole("button", { name: "Cuenta", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Nuevo chat" }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Nuevo chat" })).toBeHidden();
  });
});

test.describe("views 1440", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test("a buyer opens the knowledge graph and the Actividad from the plan", async ({
    page,
  }) => {
    const email = await signUp(page, "Comprador");
    const [account] = await db.select().from(user).where(eq(user.email, email));
    const { conversation } = await seedTechnical(account.id);
    await page.goto("/chat?id=" + conversation.id);
    await expect(page.getByLabel("Mensaje")).toBeEnabled();
    const tree = page.getByRole("complementary", { name: plan });

    const opportunity = tree.getByRole("button", {
      name: /^Reconstruir licitación anterior · Completada$/,
    });
    await expect(opportunity).toHaveAttribute("aria-pressed", "false");
    await opportunity.click();
    await expect(
      page.getByRole("tab", { name: "Oportunidad" }),
    ).toHaveAttribute("aria-selected", "true");
    await expect(
      page.getByRole("heading", { name: "Grafo de conocimiento" }),
    ).toBeVisible();
    await expect(opportunity).toHaveAttribute("aria-pressed", "true");

    // The project's record is the Actividad; Historial stays with a clause.
    await expect(tree.getByRole("button", { name: /^Historial/ })).toHaveCount(
      0,
    );
    const activity = tree.getByRole("button", { name: /^Actividad \d+$/ });
    await activity.click();
    await expect(page.getByRole("tab", { name: "Actividad" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(
      page.getByRole("heading", { name: "Actividad de la Licitación" }),
    ).toBeVisible();
    await expect(activity).toHaveAttribute("aria-pressed", "true");
    await expect(opportunity).toHaveAttribute("aria-pressed", "false");

    // Both stay in the strip, like documents.
    await page.getByRole("tab", { name: "Oportunidad" }).click();
    await expect(
      page.getByRole("heading", { name: "Grafo de conocimiento" }),
    ).toBeVisible();
  });
});

test.describe("views 390", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("a buyer opens documents and views from the plan sheet and sees each tab", async ({
    page,
  }) => {
    const email = await signUp(page, "Comprador");
    const [account] = await db.select().from(user).where(eq(user.email, email));
    const { conversation } = await seedTechnical(account.id);
    await page.goto("/chat?id=" + conversation.id);
    await expect(page.getByLabel("Mensaje")).toBeEnabled();
    for (const [row, tab] of [
      [/^Bases técnicas$/, "Bases técnicas"],
      [/^Actividad \d+$/, "Actividad"],
      [/^Reconstruir licitación anterior · Completada$/, "Oportunidad"],
    ] as const) {
      await page.getByRole("button", { name: plan }).click();
      await page.getByRole("dialog").getByRole("button", { name: row }).click();
      await expect(page.getByRole("dialog")).toBeHidden();
      // The strip scrolls the chosen tab into view.
      await expect(page.getByRole("tab", { name: tab })).toBeInViewport({
        ratio: 0.9,
      });
    }
  });
});

test.describe("tree 390", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("a buyer opens the Bases técnicas from the plan sheet on a phone", async ({
    page,
  }) => {
    const email = await signUp(page, "Comprador");
    const [account] = await db.select().from(user).where(eq(user.email, email));
    const { conversation } = await seedTechnical(account.id);
    await page.goto("/chat?id=" + conversation.id);
    await expect(page.getByLabel("Mensaje")).toBeEnabled();
    const trigger = page.getByRole("button", { name: plan });
    await trigger.click();
    const sheet = page.getByRole("dialog");
    await expect(sheet).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(trigger).toBeFocused();

    await trigger.click();
    await operate(sheet);
    await expect(
      sheet.getByRole("button", { name: "Cuenta", exact: true }),
    ).toBeVisible();
    for (const control of await sheet.getByRole("button").all()) {
      const box = await control.boundingBox();
      expect(
        box?.height,
        (await control.textContent()) ?? "",
      ).toBeGreaterThanOrEqual(44);
    }
    const document = sheet.getByRole("button", {
      name: "Bases técnicas",
      exact: true,
    });
    await document.focus();
    await document.press("Enter");
    await expect(sheet).toBeHidden();
    await expect(
      page.getByRole("heading", {
        name: "Bases técnicas",
        exact: true,
        level: 1,
      }),
    ).toBeVisible();
  });
});
