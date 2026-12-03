import { test, expect } from "@playwright/test";

test("the local 5etools copy is the default source and imports work with external requests denied", async ({
  page,
}) => {
  const external: string[] = [];
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "127.0.0.1") {
      external.push(url.origin);
      return route.abort();
    }
    return route.continue();
  });
  const response = await page.goto("/");
  expect(response?.headers()["content-security-policy"]).toContain(
    "connect-src 'self' https://dnd5e.lamagra.link;",
  );
  await page.getByLabel("Username", { exact: true }).fill("browser-offline");
  await page.getByLabel("Password", { exact: true }).fill("browser-test-pass");
  await page.locator('form button[type="submit"]').click();
  await page.getByRole("button", { name: "Bestiary", exact: true }).click();
  await page
    .getByRole("button", { name: "Import monsters", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("button", { name: "Connect to remote catalogue" }),
  ).toHaveCount(0);
  await expect(
    dialog.getByRole("radio", { name: "Local 5etools copy" }),
  ).toBeChecked();
  await expect(dialog.locator('input[type="file"]')).toHaveCount(0);
  await expect(
    dialog.getByText("Local 5etools copy · 2 monsters indexed", {
      exact: true,
    }),
  ).toBeVisible();
  await dialog.getByPlaceholder("Type at least two characters…").fill("drake");
  await expect(
    dialog.getByText(/CR 3 · Large dragon · AC 16 · HP 42/),
  ).toBeVisible();
  await dialog.getByText("View stat block for Offline drake").click();
  const preview = dialog.getByRole("img", { name: "Offline drake token" });
  await expect(preview).toBeVisible();
  await dialog.getByLabel("Select Offline drake", { exact: true }).check();
  await dialog
    .getByRole("button", { name: "Import selected (1)", exact: true })
    .click();
  await expect(
    page.getByText("Import complete: 1 added, 0 replaced, 0 discarded", {
      exact: true,
    }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Import monsters", exact: true })
    .click();
  await dialog.getByPlaceholder("Type at least two characters…").fill("drake");
  await dialog.getByLabel("Select Offline drake", { exact: true }).check();
  page.once("dialog", (prompt) => prompt.accept());
  await dialog
    .getByRole("button", { name: "Import selected (1)", exact: true })
    .click();
  await expect(
    page.getByText("Import complete: 0 added, 1 replaced, 0 discarded", {
      exact: true,
    }),
  ).toBeVisible();
  // The local copy had matches and the token, so nothing left this server.
  expect(external).toEqual([]);
});

test("a search with no local match falls back to dnd5e.lamagra.link", async ({
  page,
}) => {
  const requests: string[] = [];
  const payloads: Record<string, unknown> = {
    "/search/index.json": {
      m: { s: { MM: 1 } },
      x: [{ c: 1, n: "Fallback goblin", s: 1 }],
    },
    "/data/bestiary/index.json": { MM: "bestiary-mm.json" },
    "/data/bestiary/bestiary-mm.json": {
      monster: [
        { name: "Fallback goblin", source: "MM", type: "humanoid", cr: "1/4" },
      ],
    },
  };
  await page.route("https://dnd5e.lamagra.link/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    requests.push(path);
    return route.fulfill({
      json: payloads[path],
      headers: { "access-control-allow-origin": "*" },
    });
  });
  await page.goto("/");
  await page.getByLabel("Username", { exact: true }).fill("browser-offline");
  await page.getByLabel("Password", { exact: true }).fill("browser-test-pass");
  await page.locator('form button[type="submit"]').click();
  await page.getByRole("button", { name: "Bestiary", exact: true }).click();
  await page
    .getByRole("button", { name: "Import monsters", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByText("Local 5etools copy · 2 monsters indexed", {
      exact: true,
    }),
  ).toBeVisible();
  await dialog.getByPlaceholder("Type at least two characters…").fill("drake");
  await expect(dialog.getByText(/CR 3 · Large dragon/)).toBeVisible();
  expect(requests).toEqual([]);
  await dialog.getByPlaceholder("Type at least two characters…").fill("goblin");
  await expect(
    dialog.getByText("Fallback goblin", { exact: true }),
  ).toBeVisible();
  await expect(
    dialog.getByText(
      "No local match; showing results from dnd5e.lamagra.link.",
    ),
  ).toBeVisible();
  expect(requests).toContain("/data/bestiary/bestiary-mm.json");
});
