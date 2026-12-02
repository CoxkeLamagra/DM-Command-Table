import { test, expect, type Page } from "@playwright/test";

async function addSingleUse(page: Page, name: string) {
  await page.locator("body").press("a");
  const picker = page.getByRole("dialog");
  await expect(picker).toBeVisible();
  await picker.getByRole("tab", { name: "Single-use", exact: true }).click();
  await picker.getByLabel("Single-use name").fill(name);
  await picker
    .getByRole("button", { name: "Add single-use combatant", exact: true })
    .click();
  if (await picker.isVisible()) await page.keyboard.press("Escape");
  await expect(picker).toBeHidden();
}

test("combat keyboard shortcuts drive turns, selection, HP and saving", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("Username", { exact: true }).fill("browser-shortcuts");
  await page.getByLabel("Password", { exact: true }).fill("browser-test-pass");
  await page.locator('form button[type="submit"]').click();
  await page.getByRole("button", { name: "Combat", exact: true }).click();
  await expect(page.getByLabel("Combat turn controls")).toBeVisible();

  // ? opens the help dialog, which lists the shortcuts.
  await page.locator("body").press("?");
  const help = page.getByRole("dialog");
  await expect(
    help.getByRole("heading", { name: "Keyboard shortcuts", exact: true }),
  ).toBeVisible();
  await expect(help.getByText("Next turn", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(help).toBeHidden();

  // A opens the picker.
  await addSingleUse(page, "Alpha");
  await addSingleUse(page, "Beta");
  const rows = page.locator("button[data-combatant-row]");
  await expect(rows).toHaveCount(2);

  // Typing in a field never triggers a shortcut.
  const name = page.getByLabel("Combatant name", { exact: true });
  await name.click();
  await page.keyboard.type("dan");
  await expect(name).toHaveValue("dan");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(name).not.toBeFocused();

  // Arrow keys and J/K move the selection, T returns to the active turn.
  const selectedName = () =>
    page.locator('button[data-combatant-row][aria-pressed="true"] strong');
  const first = await rows.nth(0).locator("strong").textContent();
  const second = await rows.nth(1).locator("strong").textContent();
  await page.locator("body").press("t");
  await expect(selectedName()).toHaveText(first!);
  await page.keyboard.press("ArrowDown");
  await expect(selectedName()).toHaveText(second!);
  await page.keyboard.press("k");
  await expect(selectedName()).toHaveText(first!);
  await page.keyboard.press("j");
  await expect(selectedName()).toHaveText(second!);
  await page.keyboard.press("t");
  await expect(selectedName()).toHaveText(first!);

  // D focuses the amount; Enter damages, Shift+Enter heals.
  const hp = page.getByLabel("Current hit points", { exact: true });
  await expect(hp).toHaveValue("10");
  await page.keyboard.press("d");
  const amount = page.getByLabel("Damage or healing amount");
  await expect(amount).toBeFocused();
  await page.keyboard.type("3");
  await page.keyboard.press("Enter");
  await expect(hp).toHaveValue("7");
  await page.keyboard.press("Shift+Enter");
  await expect(hp).toHaveValue("10");
  await page.keyboard.press("Escape");
  await expect(amount).not.toBeFocused();

  // H makes Enter heal; Shift+U undoes the last HP change.
  await page.keyboard.press("d");
  await page.keyboard.type("4");
  await page.keyboard.press("Enter");
  await expect(hp).toHaveValue("6");
  await page.keyboard.press("Escape");
  await page.keyboard.press("h");
  await page.keyboard.type("2");
  await page.keyboard.press("Enter");
  await expect(hp).toHaveValue("8");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Shift+U");
  await expect(hp).toHaveValue("6");

  // C focuses the condition field.
  await page.keyboard.press("c");
  await expect(
    page.getByLabel("Condition name", { exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Escape");

  // Ctrl+S saves, N advances one turn per press.
  await page.keyboard.press("Control+s");
  await expect(
    page.getByRole("status", { name: "Combat: Saved", exact: true }),
  ).toBeVisible();
  const currentTurn = page
    .getByLabel("Combat turn controls")
    .locator("p.truncate");
  await expect(currentTurn).toHaveText(first!);
  await page.keyboard.press("n");
  await expect(currentTurn).toHaveText(second!);
  await expect(selectedName()).toHaveText(second!);

  // U undoes the last saved change (the turn).
  await page.keyboard.press("u");
  await expect(currentTurn).toHaveText(first!);
});

test("shortcuts stand aside while a dialog is open", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Username", { exact: true }).fill("browser-shortcuts");
  await page.getByLabel("Password", { exact: true }).fill("browser-test-pass");
  await page.locator('form button[type="submit"]').click();
  await page.getByRole("button", { name: "Combat", exact: true }).click();
  await page.getByRole("button", { name: "Keyboard shortcuts" }).click();
  const help = page.getByRole("dialog");
  await expect(help.getByText("Add combatants", { exact: true })).toBeVisible();
  // Shortcuts stand aside while a dialog is open.
  await page.keyboard.press("a");
  await expect(
    page.getByRole("heading", { name: "Keyboard shortcuts", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(1);
});
