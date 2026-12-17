import { test, expect } from "@playwright/test";

test("update endpoints require administrator access and reject unapproved commands", async ({
  request,
}) => {
  expect((await request.get("/api/admin/updates")).status()).toBe(403);
  expect((await request.get("/api/admin/logs")).status()).toBe(403);
  expect(
    (
      await request.post("/api/admin/updates", { data: { action: "start" } })
    ).status(),
  ).toBe(403);
  expect((await request.get("/api/admin/backups")).status()).toBe(403);
  expect(
    (
      await request.post("/api/admin/backups", { data: { action: "create" } })
    ).status(),
  ).toBe(403);
  await request.post("/api/auth", {
    data: {
      action: "login",
      username: "browser-batch1",
      password: "browser-test-pass",
    },
  });
  expect((await request.get("/api/admin/logs")).status()).toBe(403);
  expect((await request.delete("/api/admin/logs")).status()).toBe(403);
  expect((await request.get("/api/admin/updates")).status()).toBe(403);
  expect(
    (
      await request.post("/api/admin/updates", { data: { action: "start" } })
    ).status(),
  ).toBe(403);
  await request.post("/api/auth", {
    data: {
      action: "login",
      username: "browser-updates",
      password: "browser-test-pass",
    },
  });
  const state = await request.get("/api/admin/updates");
  expect(state.status()).toBe(200);
  expect(await state.json()).toEqual({ available: false, job: null });
  expect(state.headers()["cache-control"]).toContain("no-store");
  expect(
    (
      await request.post("/api/admin/updates", {
        data: { action: "start", target: "; id" },
      })
    ).status(),
  ).toBe(400);
  expect(
    (
      await request.post("/api/admin/updates", { data: { action: "start" } })
    ).status(),
  ).toBe(503);
  expect(
    (
      await request.post("/api/admin/updates", {
        headers: { origin: "https://attacker.invalid" },
        data: { action: "start" },
      })
    ).status(),
  ).toBe(403);
  const logs = await request.get("/api/admin/logs");
  expect(logs.status()).toBe(200);
  expect(logs.headers()["x-request-id"]).toMatch(/^[0-9a-f]{8}$/);
  const logState = (await logs.json()) as {
    errors: unknown[];
    startedAt: string;
  };
  expect(Array.isArray(logState.errors)).toBe(true);
  expect(Number.isNaN(Date.parse(logState.startedAt))).toBe(false);
  // Backups: only fixed actions and listed backup folders.
  expect(
    (
      await request.post("/api/admin/backups", {
        data: { action: "create", destination: "/etc" },
      })
    ).status(),
  ).toBe(400);
  expect(
    (
      await request.post("/api/admin/backups", {
        headers: { origin: "https://attacker.invalid" },
        data: { action: "create" },
      })
    ).status(),
  ).toBe(403);
  for (const name of ["..%2Fuploads", "restored-copy", "%2E%2E%2F%2E%2E"]) {
    expect((await request.get(`/api/admin/backups/${name}`)).status()).toBe(
      404,
    );
    expect((await request.delete(`/api/admin/backups/${name}`)).status()).toBe(
      404,
    );
  }
  expect(
    (
      await request.delete("/api/admin/backups", {
        data: { names: ["..%2Fuploads", "restored-copy"] },
      })
    ).status(),
  ).toBe(404);
  expect(
    (
      await request.delete("/api/admin/backups", {
        data: { names: [], path: "/etc" },
      })
    ).status(),
  ).toBe(400);
  expect(
    (
      await request.delete("/api/admin/backups", {
        headers: { origin: "https://attacker.invalid" },
        data: { names: ["restored-copy"] },
      })
    ).status(),
  ).toBe(403);
});

test("5etools update endpoints require administrator access and accept only fixed actions", async ({
  request,
}) => {
  expect((await request.get("/api/admin/catalogue-updates")).status()).toBe(
    403,
  );
  await request.post("/api/auth", {
    data: {
      action: "login",
      username: "browser-batch1",
      password: "browser-test-pass",
    },
  });
  expect(
    (
      await request.post("/api/admin/catalogue-updates", {
        data: { action: "check" },
      })
    ).status(),
  ).toBe(403);
  await request.post("/api/auth", {
    data: {
      action: "login",
      username: "browser-updates",
      password: "browser-test-pass",
    },
  });
  const state = await request.get("/api/admin/catalogue-updates");
  expect(state.status()).toBe(200);
  expect(await state.json()).toEqual({
    available: false,
    supported: false,
    mapsSupported: false,
    job: null,
  });
  for (const data of [
    { action: "pull" },
    { action: "maps", folder: "/etc" },
    { action: "update", path: "/etc" },
    { action: "check", remote: "https://attacker.invalid/x.git" },
  ])
    expect(
      (await request.post("/api/admin/catalogue-updates", { data })).status(),
    ).toBe(400);
  expect(
    (
      await request.post("/api/admin/catalogue-updates", {
        data: { action: "check" },
      })
    ).status(),
  ).toBe(503);
});

test("administrator sections preserve drafts, support keyboard/mobile navigation and keep update controls", async ({
  page,
}) => {
  let cleared = false;
  await page.route("**/api/admin/logs", async (route) => {
    if (route.request().method() === "DELETE") cleared = true;
    await route.fulfill({
      json: {
        startedAt: new Date().toISOString(),
        errors: cleared
          ? []
          : [
              {
                id: "e1",
                time: new Date().toISOString(),
                level: "error",
                message: "Unexpected API error",
                requestId: "abcd1234",
                method: "PATCH",
                path: "/api/campaigns/c1/combat",
                status: 500,
                error: {
                  name: "TypeError",
                  message: "Cannot read properties of undefined",
                  stack:
                    "TypeError: Cannot read properties of undefined\n    at combat.ts:12",
                },
              },
            ],
      },
    });
  });
  page.on("dialog", (dialog) => void dialog.accept());
  await page.goto("/");
  await page.getByLabel("Username", { exact: true }).fill("browser-updates");
  await page.getByLabel("Password", { exact: true }).fill("browser-test-pass");
  await page.locator('form button[type="submit"]').click();
  await page
    .getByRole("button", { name: "Administration", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Application updates" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Update application", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByText("GUI updates require the Debian LXC update service.", {
      exact: false,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "5etools bestiary, tokens and maps" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Check for updates", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", {
      name: "Update bestiary and tokens",
      exact: true,
    }),
  ).toBeDisabled();
  const sections = page.getByRole("tablist", {
    name: "Administration sections",
  });
  await expect(sections.getByRole("tab")).toHaveCount(6);
  await sections
    .getByRole("tab", { name: "Update application", exact: true })
    .focus();
  await page.keyboard.press("ArrowRight");
  await expect(
    sections.getByRole("tab", { name: "Server settings", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  const settings = page.getByRole("tabpanel", {
    name: "Server settings",
    exact: true,
  });
  const lifetime = settings.getByRole("spinbutton", {
    name: "Session lifetime",
    exact: false,
  });
  await lifetime.fill("42");
  await sections
    .getByRole("tab", { name: "Account administration", exact: true })
    .click();
  const accounts = page.getByRole("tabpanel", {
    name: "Account administration",
    exact: true,
  });
  await accounts
    .getByPlaceholder("Username", { exact: true })
    .fill("unsaved-account");
  await expect(
    accounts.getByText("Account registration", { exact: true }),
  ).toBeVisible();
  await expect(
    accounts.getByRole("button", { name: "Create", exact: true }),
  ).toBeVisible();
  await sections
    .getByRole("tab", { name: "Screenshot library", exact: true })
    .click();
  const library = page.getByRole("tabpanel", {
    name: "Screenshot library",
    exact: true,
  });
  await expect(
    library.getByRole("heading", { name: "Screenshot library", exact: true }),
  ).toBeVisible();
  await expect(library.getByText("Upload", { exact: true })).toBeVisible();
  await expect(settings).not.toBeVisible();
  await expect(accounts).not.toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  const bounds = await sections.boundingBox();
  expect(bounds).not.toBeNull();
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(390);
  await sections
    .getByRole("tab", { name: "Account administration", exact: true })
    .click();
  await expect(
    accounts.getByPlaceholder("Username", { exact: true }),
  ).toHaveValue("unsaved-account");
  await sections
    .getByRole("tab", { name: "Server settings", exact: true })
    .click();
  await expect(lifetime).toHaveValue("42");
  await sections
    .getByRole("tab", { name: "Update application", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Application updates" }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Recent errors", exact: true }).click();
  const panel = page.getByRole("tabpanel", {
    name: "Recent errors",
    exact: true,
  });
  await expect(
    panel.getByText(
      "Unexpected API error: Cannot read properties of undefined",
    ),
  ).toBeVisible();
  await panel.getByText("Unexpected API error", { exact: false }).click();
  await expect(
    panel.getByText("Request id: abcd1234", { exact: false }),
  ).toBeVisible();
  await expect(
    panel.getByText("at combat.ts:12", { exact: false }),
  ).toBeVisible();
  await panel.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(
    panel.getByText("No errors recorded since the server started."),
  ).toBeVisible();
  expect(cleared).toBe(true);

  await sections.getByRole("tab", { name: "Backups", exact: true }).click();
  const backups = page.getByRole("tabpanel", { name: "Backups", exact: true });
  await backups.getByRole("button", { name: "Create backup" }).click();
  const list = backups.getByRole("list", { name: "Backups" });
  await expect(list.getByRole("listitem")).toHaveCount(1, { timeout: 30_000 });
  await expect(list.getByText(/screenshots?$/)).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    list.getByRole("link", { name: "Download" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(
    /^dm-command-table-backup-.+\.tar\.gz$/,
  );
  expect(await download.failure()).toBeNull();

  await list.getByRole("button", { name: /Delete backup from/ }).click();
  await expect(backups.getByText("No backups yet.")).toBeVisible();

  // Bulk delete: select backups with their checkboxes or all at once.
  for (const count of [1, 2, 3]) {
    await backups.getByRole("button", { name: "Create backup" }).click();
    await expect(list.getByRole("listitem")).toHaveCount(count, {
      timeout: 30_000,
    });
  }
  await expect(
    backups.getByRole("button", { name: /Delete selected/ }),
  ).toHaveCount(0);
  await list
    .getByRole("checkbox", { name: /Select backup from/ })
    .first()
    .check();
  await expect(backups.getByText("1 of 3 selected")).toBeVisible();
  await backups.getByRole("checkbox", { name: "Select all backups" }).click();
  await expect(backups.getByText("3 of 3 selected")).toBeVisible();
  await backups.getByRole("checkbox", { name: "Select all backups" }).click();
  await expect(backups.getByText("Select all")).toBeVisible();
  for (const box of await list
    .getByRole("checkbox", { name: /Select backup from/ })
    .all()
    .then((boxes) => boxes.slice(0, 2)))
    await box.check();
  await backups.getByRole("button", { name: "Delete selected (2)" }).click();
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await backups.getByRole("checkbox", { name: "Select all backups" }).click();
  await backups.getByRole("button", { name: "Delete selected (1)" }).click();
  await expect(backups.getByText("No backups yet.")).toBeVisible();
});

test("update panel shows progress, reconnects and retains completion logs", async ({
  page,
}) => {
  let started = false,
    completed = false,
    disconnected = false;
  const job = {
    id: "job-1",
    status: "running",
    target: "latest",
    actor: "admin",
    startedAt: Date.now(),
    finishedAt: null,
    exitCode: null,
    steps: [{ id: "verify", status: "running" }],
    log: "Verifying local package\n",
  };
  await page.route("**/api/admin/updates", async (route) => {
    if (route.request().method() === "POST") started = true;
    else if (disconnected) {
      await route.abort();
      return;
    }
    await route.fulfill({
      json: {
        available: true,
        target: "latest",
        job: started
          ? completed
            ? {
                ...job,
                status: "succeeded",
                finishedAt: Date.now(),
                exitCode: 0,
                steps: [{ id: "verify", status: "succeeded" }],
                log: "Completed <script>literal log text</script>",
              }
            : job
          : null,
      },
    });
  });
  await page.goto("/");
  await page.getByLabel("Username", { exact: true }).fill("browser-updates");
  await page.getByLabel("Password", { exact: true }).fill("browser-test-pass");
  await page.locator('form button[type="submit"]').click();
  await page
    .getByRole("button", { name: "Administration", exact: true })
    .click();
  const panel = page.getByRole("region", { name: "Application updates" });
  page.on("dialog", (dialog) => dialog.accept());
  await panel
    .getByRole("button", { name: "Update application", exact: true })
    .click();
  await expect(
    panel.getByText("Verify release and source checks", { exact: true }),
  ).toBeVisible();
  await expect(
    panel.getByRole("button", { name: "Update running…", exact: true }),
  ).toBeDisabled();
  disconnected = true;
  await expect(
    panel.getByText(/Retrying; the application may be restarting/),
  ).toBeVisible({ timeout: 10000 });
  disconnected = false;
  completed = true;
  await expect(
    panel.getByText("Update completed successfully.", { exact: true }),
  ).toBeVisible({ timeout: 10000 });
  await panel.getByText("Update log (latest 64 KB)", { exact: true }).click();
  await expect(panel.locator("pre")).toHaveText(
    "Completed <script>literal log text</script>",
  );
  await expect(
    panel.getByRole("button", { name: "Reload application" }),
  ).toBeVisible();
});

test("5etools panel checks, updates and shows each checkout's result", async ({
  page,
}) => {
  const repository = (id: string, status: string, extra = {}) => ({
    id,
    status,
    path: id === "bestiary" ? "/opt/5etools-src" : "/opt/5etools-img",
    branch: "main",
    local: "a".repeat(40),
    localDate: "2026-11-01T10:00:00Z",
    remote: "b".repeat(40),
    previous: null,
    version: id === "bestiary" ? "2.15.0" : null,
    shallow: true,
    message: null,
    ...extra,
  });
  let job: Record<string, unknown> | null = null;
  const posted: unknown[] = [];
  await page.route("**/api/admin/catalogue-updates", async (route) => {
    if (route.request().method() === "POST") {
      const { action } = route.request().postDataJSON();
      posted.push(action);
      job = {
        id: action,
        mode: action,
        status: "running",
        actor: "admin",
        startedAt: Date.now(),
        finishedAt: null,
        exitCode: null,
        log: "",
        repositories: [],
        checkedAt: null,
        checked: (job?.checked as unknown[]) ?? [],
      };
    } else if (job?.status === "running" && job.mode === "maps") {
      const checked = [
        repository("bestiary", "current"),
        repository("tokens", "updated", { maps: true }),
      ];
      job = {
        ...job,
        status: "succeeded",
        finishedAt: Date.now(),
        exitCode: 0,
        log: "Tokens and maps: adventure maps added.\n",
        repositories: checked,
        checked,
        checkedAt: Date.now(),
      };
    } else if (job?.status === "running") {
      const updating = job.mode === "update";
      const checked = updating
        ? [
            repository("bestiary", "updated", {
              local: "b".repeat(40),
              previous: "a".repeat(40),
            }),
            repository("tokens", "current", { maps: false }),
          ]
        : [
            repository("bestiary", "available"),
            repository("tokens", "current", { maps: false }),
          ];
      job = {
        ...job,
        status: "succeeded",
        finishedAt: Date.now(),
        exitCode: 0,
        log: updating
          ? "Bestiary data: updated.\n"
          : "Bestiary data: update available.\n",
        repositories: checked,
        checked,
        checkedAt: Date.now(),
      };
    }
    await route.fulfill({
      json: { available: true, supported: true, mapsSupported: true, job },
    });
  });
  page.on("dialog", (dialog) => dialog.accept());
  await page.goto("/");
  await page.getByLabel("Username", { exact: true }).fill("browser-updates");
  await page.getByLabel("Password", { exact: true }).fill("browser-test-pass");
  await page.locator('form button[type="submit"]').click();
  await page
    .getByRole("button", { name: "Administration", exact: true })
    .click();
  const panel = page.getByRole("region", {
    name: "5etools bestiary, tokens and maps",
  });
  const update = panel.getByRole("button", {
    name: "Update bestiary and tokens",
    exact: true,
  });
  await expect(update).toBeDisabled();
  await panel
    .getByRole("button", { name: "Check for updates", exact: true })
    .click();
  await expect(
    panel.getByText("Update available", { exact: true }),
  ).toBeVisible();
  await expect(
    panel.getByText("Version 2.15.0", { exact: false }),
  ).toBeVisible();
  await expect(update).toBeEnabled();
  await update.click();
  await expect(panel.getByText("Updated", { exact: true })).toBeVisible();
  await expect(
    panel.getByText("was aaaaaaaaaa", { exact: false }),
  ).toBeVisible();
  await expect(update).toBeDisabled();
  // The image checkout has no adventure maps yet: offer the download.
  await expect(panel.getByText("Adventure maps not installed.")).toBeVisible();
  await panel
    .getByRole("button", { name: "Download adventure maps", exact: true })
    .click();
  await expect(panel.getByText("Adventure maps installed.")).toBeVisible();
  await expect(
    panel.getByRole("button", { name: "Download adventure maps" }),
  ).toHaveCount(0);
  expect(posted).toEqual(["check", "update", "maps"]);
});
