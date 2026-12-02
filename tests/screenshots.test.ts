import assert from "node:assert/strict";
import test from "node:test";
import { createCampaignRepository } from "../server/campaigns/campaign-repository.ts";
import { createContentRepository } from "../server/content/content-repository.ts";
import {
  deleteScreenshot,
  extractScreenshotIds,
  listScreenshots,
} from "../server/media/screenshots.ts";
import {
  createTestDatabase,
  insertUsers,
  addCampaignMember,
} from "./helpers/database.ts";

test("embedded screenshots become protected campaign resources", async () => {
  const database = createTestDatabase();
  const now = Date.now();
  insertUsers(database, ["owner", "viewer"]);
  const campaign = createCampaignRepository(database).create("owner", {
    name: "Campaign",
  });
  addCampaignMember(database, campaign.id, "viewer", "viewer", now);
  const screenshotId = crypto.randomUUID();
  database
    .prepare(
      "INSERT INTO screenshots (id,filename,original_name,mime_type,size,uploaded_by,created_at) VALUES (?,?,?,?,?,?,?)",
    )
    .run(
      screenshotId,
      `${screenshotId}.webp`,
      "map.png",
      "image/webp",
      10,
      "owner",
      now,
    );
  const content = createContentRepository(database);
  content.createSession(campaign.id, "owner", {
    title: "Map",
    date: "",
    status: "planned",
    sortOrder: 0,
    notes: `<p>Map</p><img src="/api/screenshots/${screenshotId}">`,
  });
  assert.deepEqual(
    extractScreenshotIds(`<img src='/api/screenshots/${screenshotId}'>`),
    [screenshotId],
  );
  assert.equal(listScreenshots(database, "viewer", false)[0]?.id, screenshotId);
  assert.equal(
    await deleteScreenshot(database, screenshotId, "owner", false),
    "referenced",
  );
  database.close();
});

test("image uploads reject SVG payloads disguised as PNG", async () => {
  const { saveScreenshot } = await import("../server/media/screenshots.ts");
  const database = createTestDatabase();
  const file = new File(
    [
      '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>',
    ],
    "fake.png",
    { type: "image/png" },
  );
  await assert.rejects(
    () => saveScreenshot(database, file, "owner"),
    /not a valid supported image/,
  );
  assert.equal(
    (
      database.prepare("SELECT COUNT(*) AS count FROM screenshots").get() as {
        count: number;
      }
    ).count,
    0,
  );
  database.close();
});
