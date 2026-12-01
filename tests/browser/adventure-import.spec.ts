import { test, expect } from "@playwright/test";

test("a new campaign is created from an adventure in the local 5etools copy", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("Username", { exact: true }).fill("browser-adventure");
  await page.getByLabel("Password", { exact: true }).fill("browser-test-pass");
  await page.locator('form button[type="submit"]').click();
  const menu = page.getByRole("complementary", { name: "Workspace menu" });
  await menu
    .getByRole("button", { name: "New campaign from adventure" })
    .click();

  const dialog = page.getByRole("dialog", {
    name: "New campaign from adventure",
  });
  await dialog
    .getByLabel("Search adventures")
    .fill("https://example.test/adventure.html#tst");
  await expect(dialog.getByText("1 of 2 adventures")).toBeVisible();
  await dialog.getByRole("button", { name: /The Test Delve/ }).click();

  await expect(dialog.getByLabel("Campaign name")).toHaveValue(
    "The Test Delve",
  );
  await expect(dialog.getByLabel("What Introduction becomes")).toHaveValue(
    "notes",
  );
  await expect(dialog.getByLabel("What Credits becomes")).toHaveValue("skip");
  await dialog.getByLabel("What The Village becomes").selectOption("skip");
  await expect(dialog.getByText(/Creates 1 planned session/)).toBeVisible();
  await dialog.getByLabel("Campaign name").fill("Browser delve");
  await dialog.getByRole("button", { name: "Create campaign" }).click();

  await expect(dialog).toBeHidden();
  await expect(page.locator("#campaign")).toHaveValue(/.+/);
  await expect(
    page.locator("#campaign option:checked", { hasText: "Browser delve" }),
  ).toHaveCount(1);
  await menu.getByRole("button", { name: "Story", exact: true }).click();
  await expect(page.getByText("Area 1: Entrance").first()).toBeVisible();
  await expect(page.getByText("Area 2: Chasm").first()).toBeVisible();
  await menu.getByRole("button", { name: "Sessions", exact: true }).click();
  await expect(page.getByText("The Cave").first()).toBeVisible();
});
