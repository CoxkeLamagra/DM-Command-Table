import { test, expect, type Page } from "@playwright/test";

async function login(page: Page) {
  await page.goto("/");
  await page.getByLabel("Username", { exact: true }).fill("browser-richtext");
  await page.getByLabel("Password", { exact: true }).fill("browser-test-pass");
  await page.locator('form button[type="submit"]').click();
}

test("clicking into saved rich text without typing leaves the record unchanged", async ({
  page,
}) => {
  await login(page);
  const notes = page.getByRole("textbox", { name: /World notes/ });
  await notes.click();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("First line");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Third line");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: false }).first()).toBeVisible();
  // The server stores `<br />` where the browser writes `<br>`; merely
  // focusing and leaving the editor must not count as an edit.
  await notes.click();
  await page.getByText("Campaign details", { exact: true }).click();
  await page.reload();
  await expect(notes).toContainText("Third line");
  await expect(page.getByText(/draft available/)).toHaveCount(0);
  let prompted = false;
  page.on("dialog", async (dialog) => {
    prompted = true;
    await dialog.dismiss();
  });
  await notes.click();
  await page.getByText("Campaign details", { exact: true }).click();
  await page
    .getByRole("button", { name: /Players/ })
    .first()
    .click();
  expect(prompted).toBe(false);
});
