import { expect, type Locator, type Page } from "@playwright/test";

export async function writeDocument(
  page: Page,
  label: string,
  text: string,
  scope: Page | Locator = page,
) {
  const toggle = scope.getByRole("button", { name: "Editar " + label });
  await toggle.click();
  const editor = page.getByRole("region", { name: label, exact: true });
  // Univer takes the focus once it has drawn the text and placed the caret.
  await expect(editor.locator('[contenteditable="true"]')).toBeFocused({
    timeout: 20000,
  });
  // Univer selects the paragraph first and the whole document on the
  // second press.
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type(text);
  await page.keyboard.press("Escape");
  await expect(editor).toHaveCount(0);
  await expect(toggle).toBeFocused();
  for (const paragraph of text.split("\n"))
    await expect(scope.getByText(paragraph)).not.toHaveCount(0);
}
