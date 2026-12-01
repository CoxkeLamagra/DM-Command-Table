import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import path from "node:path";
import { runMigrations } from "../db/migrations.ts";
import { handleApi } from "../server/api/api-router.ts";
import {
  listLocalAdventures,
  readLocalAdventure,
  resetLocalAdventures,
} from "../server/adventures/adventure-source.ts";
import {
  buildAdventureCampaign,
  defaultChapterRole,
  NOTES_LIMIT,
  previewAdventure,
} from "../server/adventures/adventure-campaign.ts";
import {
  renderEntries,
  renderInline,
} from "../server/adventures/adventure-html.ts";
import { validatePortableCampaign } from "../server/campaigns/campaign-portable.ts";
import { sanitizeRichText } from "../server/security/sanitize-rich-text.ts";

const fixture = path.resolve("tests/fixtures/5etools-src");
const userId = "10000000-0000-4000-8000-000000000001";

test("a missing local copy reports no adventures instead of failing", async () => {
  resetLocalAdventures();
  const missing = path.join(tmpdir(), "dmct-no-5etools-here");
  assert.deepEqual(await listLocalAdventures(missing), {
    available: false,
    adventures: [],
  });
  assert.equal(await readLocalAdventure("TST", missing), null);
});

test("the adventure list is read from data/adventures.json and skips invalid entries", async () => {
  resetLocalAdventures();
  const list = await listLocalAdventures(fixture);
  assert.equal(list.available, true);
  assert.deepEqual(
    list.adventures.map((item) => [item.id, item.name]),
    [
      ["MIA", "Missing File"],
      ["TST", "The Test Delve"],
    ],
  );
  const delve = list.adventures.find((item) => item.id === "TST")!;
  assert.equal(delve.levelStart, 1);
  assert.equal(delve.levelEnd, 3);
  assert.deepEqual(delve.chapters, [
    "Introduction",
    "The Cave",
    "The Village",
    "Credits",
  ]);
});

test("adventures are looked up by id, case-insensitively, and never by path", async () => {
  resetLocalAdventures();
  assert.ok(await readLocalAdventure("tst", fixture));
  assert.equal(await readLocalAdventure("MIA", fixture), null);
  assert.equal(await readLocalAdventure("../bestiary/index", fixture), null);
  assert.equal(await readLocalAdventure("NOPE", fixture), null);
});

test("inline 5etools tags become text and escaped HTML", () => {
  assert.equal(
    renderInline("A {@creature goblin|XMM|goblins} and a {@creature Ogre|XMM}"),
    "A goblins and a Ogre",
  );
  assert.equal(renderInline("{@dc 15} {@hit 4} {@h}"), "DC 15 +4 Hit: ");
  assert.equal(
    renderInline("{@b {@i both}}"),
    "<strong><em>both</em></strong>",
  );
  assert.equal(renderInline("<script>&"), "&lt;script&gt;&amp;");
  assert.equal(
    renderInline("{@adventure the Cave|TST|1|The Cave}"),
    "the Cave",
  );
});

test("adventure entries render within the rich-text policy", () => {
  const html = renderEntries([
    { type: "insetReadaloud", entries: ["Read me."] },
    { type: "image", imageType: "map", title: "Big Map" },
    { type: "statblock", name: "Goblin" },
    { type: "hr" },
  ]);
  assert.match(html, /Read aloud/);
  assert.match(html, /<em>Read me\.<\/em>/);
  assert.match(html, /\(Map: Big Map, not included\)/);
  assert.match(html, /Stat block: Goblin/);
  assert.equal(sanitizeRichText(html).includes("Read me."), true);
});

test("default chapter roles keep introductions as notes and skip back matter", () => {
  assert.equal(defaultChapterRole("Introduction"), "notes");
  assert.equal(defaultChapterRole("Foreword: Ravenloft Revisited"), "notes");
  assert.equal(defaultChapterRole("Chapter 1: Into the Mists"), "session");
  assert.equal(defaultChapterRole("Appendix B: Monsters"), "skip");
  assert.equal(defaultChapterRole("Poster Map"), "skip");
  assert.equal(defaultChapterRole("Credits"), "skip");
});

test("one session per chapter, with its sections as linked story beats", async () => {
  resetLocalAdventures();
  const file = (await readLocalAdventure("TST", fixture))!;
  const preview = previewAdventure(file);
  assert.deepEqual(
    preview.chapters.map((chapter) => [chapter.name, chapter.role]),
    [
      ["Introduction", "notes"],
      ["The Cave", "session"],
      ["The Village", "session"],
      ["Credits", "skip"],
    ],
  );
  assert.deepEqual(preview.chapters[1]!.sections, [
    "Area 1: Entrance",
    "Area 2: Chasm",
  ]);

  const campaign = validatePortableCampaign(buildAdventureCampaign(file));
  assert.equal(campaign.campaign.name, "The Test Delve");
  assert.match(campaign.campaign.notes, /Running this adventure/);
  assert.match(campaign.campaign.notes, /Levels 1–3/);
  assert.match(campaign.campaign.notes, /Goblins &amp; worse &lt;lurk&gt;/);
  assert.doesNotMatch(campaign.campaign.notes, /fixture team\./);

  assert.deepEqual(
    campaign.sessions.map((session) => [session.title, session.status]),
    [
      ["The Cave", "planned"],
      ["The Village", "planned"],
    ],
  );
  const cave = campaign.sessions[0]!;
  assert.match(cave.notes, /<strong>level 1<\/strong>/);
  assert.match(cave.notes, /Text inside a new entry type\./);
  assert.match(cave.notes, /<li>Area 1: Entrance<\/li>/);

  assert.deepEqual(
    campaign.story.map((beat) => [beat.chapter, beat.title]),
    [
      ["The Cave", "Area 1: Entrance"],
      ["The Cave", "Area 2: Chasm"],
      ["The Village", "The Village"],
    ],
  );
  assert.deepEqual(campaign.story[0]!.sessionIds, [cave.id]);
  assert.deepEqual(campaign.story[2]!.sessionIds, [campaign.sessions[1]!.id]);
  const entrance = campaign.story[0]!.details;
  assert.match(entrance, /Four goblins attack\. A DC 12 Perception check/);
  assert.match(entrance, /\(Map: Cave Map, not included\)/);
  assert.match(
    entrance,
    /<li><strong>Loot\.<\/strong> potion of healing<\/li>/,
  );
  assert.match(entrance, /d4: 2–4 · Event: Nothing/);
  assert.doesNotMatch(JSON.stringify(campaign), /\{@/);
});

test("chapter choices change what becomes a session, notes or nothing", async () => {
  resetLocalAdventures();
  const file = (await readLocalAdventure("TST", fixture))!;
  const campaign = buildAdventureCampaign(
    file,
    [
      { index: 0, role: "session" },
      { index: 2, role: "skip" },
      { index: 3, role: "notes" },
    ],
    "  My Delve  ",
  );
  assert.equal(campaign.campaign.name, "My Delve");
  assert.deepEqual(
    campaign.sessions.map((session) => session.title),
    ["Introduction", "The Cave"],
  );
  assert.match(campaign.campaign.notes, /Written by the fixture team\./);
  assert.throws(
    () =>
      buildAdventureCampaign(
        file,
        [0, 1, 2, 3].map((index) => ({ index, role: "skip" as const })),
      ),
    /at least one chapter/,
  );
});

test("very long sections are split over several beats within the notes limit", () => {
  const paragraph = `<p>${"x".repeat(1000)}</p>`;
  const file = {
    summary: {
      id: "BIG",
      name: "Big",
      storyline: "",
      author: "",
      published: "",
      levelStart: null,
      levelEnd: null,
      chapters: ["Huge"],
    },
    data: [
      {
        type: "section",
        name: "Huge",
        entries: [
          {
            type: "entries",
            name: "Long",
            entries: Array.from({ length: 1200 }, () => paragraph.slice(3, -4)),
          },
        ],
      },
    ],
  };
  const campaign = validatePortableCampaign(buildAdventureCampaign(file));
  assert.deepEqual(
    campaign.story.map((beat) => beat.title),
    ["Long", "Long (part 2)"],
  );
  assert.ok(campaign.story.every((beat) => beat.details.length <= NOTES_LIMIT));
});

test("the API lists adventures and creates a campaign the caller owns", async () => {
  resetLocalAdventures();
  const previous = process.env.DM_COMMAND_TABLE_5ETOOLS_PATH;
  process.env.DM_COMMAND_TABLE_5ETOOLS_PATH = fixture;
  const database = new DatabaseSync(":memory:");
  try {
    database.exec("PRAGMA foreign_keys = ON");
    runMigrations(database);
    database
      .prepare(
        "INSERT INTO users (id, display_name, username, password_hash, is_admin, created_at, updated_at) VALUES (?, 'dm', 'dm', 'hash', 0, 1, 1)",
      )
      .run(userId);
    const call = (method: string, pathname: string, body?: unknown) =>
      handleApi(
        new Request(`http://localhost/api/${pathname}`, {
          method,
          headers:
            body === undefined
              ? undefined
              : { "content-type": "application/json" },
          body: body === undefined ? undefined : JSON.stringify(body),
        }),
        database,
        { userId, isAdmin: false },
      );

    const list = await call("GET", "adventures");
    assert.equal(list.status, 200);
    assert.equal(
      ((await list.json()) as { adventures: unknown[] }).adventures.length,
      2,
    );
    const preview = await call("GET", "adventures/tst");
    assert.equal(preview.status, 200);
    assert.equal((await call("GET", "adventures/MIA")).status, 404);
    assert.equal(
      (await call("POST", "adventures/TST/campaign", { chapters: "x" })).status,
      400,
    );

    const response = await call("POST", "adventures/TST/campaign", {
      name: "Delve night",
      chapters: [{ index: 3, role: "skip" }],
    });
    assert.equal(response.status, 201);
    const { campaign } = (await response.json()) as {
      campaign: { id: string; name: string; role: string };
    };
    assert.equal(campaign.name, "Delve night");
    assert.equal(campaign.role, "owner");

    const sessions = (await (
      await call("GET", `campaigns/${campaign.id}/sessions`)
    ).json()) as { sessions: { title: string; id: string }[] };
    assert.deepEqual(sessions.sessions.map((session) => session.title).sort(), [
      "The Cave",
      "The Village",
    ]);
    const story = (await (
      await call("GET", `campaigns/${campaign.id}/story`)
    ).json()) as { story: { title: string; sessionIds: string[] }[] };
    assert.equal(story.story.length, 3);
    assert.ok(story.story.every((beat) => beat.sessionIds.length === 1));
  } finally {
    database.close();
    if (previous === undefined)
      delete process.env.DM_COMMAND_TABLE_5ETOOLS_PATH;
    else process.env.DM_COMMAND_TABLE_5ETOOLS_PATH = previous;
    resetLocalAdventures();
  }
});
