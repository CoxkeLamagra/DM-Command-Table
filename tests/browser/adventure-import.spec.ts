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
  const monsters = dialog.getByLabel(
    /Also import the adventure's monsters into the Bestiary/,
  );
  await expect(
    dialog.getByText(/^4 creatures from the included/),
  ).toBeVisible();
  await dialog.getByLabel("What The Village becomes").selectOption("skip");
  await expect(dialog.getByText(/Creates 1 planned session/)).toBeVisible();
  await expect(dialog.getByText(/^1 creature from the included/)).toBeVisible();
  await dialog.getByLabel("What The Village becomes").selectOption("session");
  const maps = dialog.getByLabel(/Include the adventure's maps in the notes/);
  await expect(maps).toBeChecked();
  await expect(
    dialog.getByText(/^3 maps, including player versions/),
  ).toBeVisible();
  await expect(monsters).not.toBeChecked();
  await monsters.check();
  await dialog.getByLabel("Campaign name").fill("Browser delve");
  await dialog.getByRole("button", { name: "Create campaign" }).click();

  await expect(dialog).toBeHidden();
  await expect(page.locator("#campaign")).toHaveValue(/.+/);
  await expect(
    page.locator("#campaign option:checked", { hasText: "Browser delve" }),
  ).toHaveCount(1);
  await expect(
    page.getByText(/2 monsters added to the Bestiary; 2 not found/),
  ).toBeVisible();
  await expect(
    page.getByText(/2 maps added to the notes; 1 not in the local copy/),
  ).toBeVisible();
  await menu.getByRole("button", { name: "Bestiary", exact: true }).click();
  await expect(page.getByText("Offline drake").first()).toBeVisible();
  await expect(page.getByText("Offline wyrmling").first()).toBeVisible();
  await menu.getByRole("button", { name: "Sessions", exact: true }).click();
  await expect(page.getByText("The Cave").first()).toBeVisible();
  await expect(page.getByText("The Village").first()).toBeVisible();
  await page.getByText("The Cave").first().click();
  await expect(page.locator('img[alt="Cave Map"]').first()).toBeVisible();
  await expect(
    page.locator('img[alt="Cave Map (player version)"]').first(),
  ).toBeVisible();
  await page.screenshot({
    path: process.env.ADVENTURE_SCREENSHOT ?? "test-results/adventure-maps.png",
  });

  // Printing a map: the adventure's grid splits it into A4 sheets.
  await page.locator('img[alt="Cave Map"]').first().click();
  await page.getByRole("button", { name: "Print map on A4…" }).click();
  const print = page.getByRole("dialog", { name: "Print map" });
  await expect(print.getByText(/Grid: one square is 64 pixels/)).toBeVisible();
  await expect(
    print.getByText(/41 × 28 squares .*: 4 × 4 = 16 A4 sheets of 11 × 7/),
  ).toBeVisible();
  await expect(
    print.getByRole("button", { name: "Print 16 sheets" }),
  ).toBeVisible();
  if (process.env.MAP_PRINT_SCREENSHOT) {
    await page.waitForTimeout(500);
    await page.screenshot({ path: process.env.MAP_PRINT_SCREENSHOT });
  }
  // Adjusting the grid by hand: 10 squares across the 2560 px map.
  await print.getByRole("button", { name: "Adjust grid" }).click();
  await print.getByLabel("Squares across").fill("10");
  await expect(print.getByLabel("Square size (pixels)")).toHaveValue("256");
  await expect(
    print.getByRole("button", { name: "Print 2 sheets" }),
  ).toBeVisible();
  if (process.env.MAP_PRINT_SCREENSHOT)
    await page.screenshot({
      path: process.env.MAP_PRINT_SCREENSHOT.replace(".png", "-adjust.png"),
    });
  await print.getByRole("button", { name: "Cancel" }).click();
  await expect(
    print.getByRole("button", { name: "Print 16 sheets" }),
  ).toBeVisible();
  await page.emulateMedia({ media: "print" });
  const sheets = page.locator(".map-print-sheet");
  await expect(sheets).toHaveCount(16);
  await expect(sheets.first()).toContainText("A1");
  await expect(sheets.first()).toContainText("sheet 1 of 16");
  const box = (await sheets.first().boundingBox())!;
  // Landscape needs the fewest sheets here: 297 × 210 mm at 96 dpi.
  expect(Math.round(box.width)).toBe(1123);
  expect(Math.round(box.height)).toBe(794);
  if (process.env.MAP_PRINT_PDF)
    await page.pdf({
      path: process.env.MAP_PRINT_PDF,
      preferCSSPageSize: true,
    });
  await page.emulateMedia({ media: "screen" });
  await page.keyboard.press("Escape");
  await expect(print).toBeHidden();

  await menu.getByRole("button", { name: "Story", exact: true }).click();
  await expect(page.getByText("Area 1: Entrance")).toHaveCount(0);
});
