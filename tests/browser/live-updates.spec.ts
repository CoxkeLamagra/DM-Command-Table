import { test, expect } from "@playwright/test";

// The test server seeds this session for "browser-live", so the spec signs
// in zero times and does not eat into the shared sign-in rate limit.
const LIVE_SESSION = "browser-live-session-token-0000000000000000";

test("a change from another device shows up without waiting for a poll", async ({
  browser,
  context,
  page,
}) => {
  const baseURL = test.info().project.use.baseURL!;
  await context.addCookies([
    { name: "dmct_session", value: LIVE_SESSION, url: baseURL },
  ]);
  const stream = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/events" &&
      response.status() === 200,
  );
  await page.goto("/");
  await expect(
    page.getByRole("textbox", { name: "Campaign name", exact: true }),
  ).toHaveValue("Live updates campaign");
  const opened = await stream;
  const campaignId = new URL(opened.url()).searchParams.get("campaign")!;
  expect(opened.headers()["content-type"]).toMatch(/^text\/event-stream/);

  // A separate browser context shares no BroadcastChannel with the page, so
  // only the server push can tell the page about this change.
  const other = await browser.newContext({
    baseURL,
    storageState: await page.context().storageState(),
  });
  const { campaign } = await (
    await other.request.get(`/api/campaigns/${campaignId}`)
  ).json();
  const saved = await other.request.patch(`/api/campaigns/${campaignId}`, {
    data: { revision: campaign.revision, name: "Renamed elsewhere" },
  });
  expect(saved.ok()).toBe(true);

  // Polling would take up to 8 seconds and is paused while the stream is
  // open, so this short timeout only passes through the push.
  await expect(page.getByText("Campaign updates available")).toBeVisible({
    timeout: 4_000,
  });
  await page.getByRole("button", { name: "Reload latest" }).click();
  await expect(
    page.getByRole("textbox", { name: "Campaign name", exact: true }),
  ).toHaveValue("Renamed elsewhere");

  // A save from this page is not reported back as someone else's change.
  await page
    .getByRole("textbox", { name: "Campaign name", exact: true })
    .fill("Renamed here");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(
    page.getByRole("status", { name: "Campaign: Saved", exact: true }),
  ).toBeVisible();
  await page.waitForTimeout(2_500);
  await expect(page.getByText("Campaign updates available")).toBeHidden();

  // Without a session the stream is refused and the page keeps polling.
  const anonymous = await browser.newContext({
    baseURL,
  });
  const refused = await anonymous.request.get(
    `/api/events?campaign=${campaignId}`,
  );
  expect(refused.status()).toBe(401);
  await anonymous.close();
  await other.close();
});
