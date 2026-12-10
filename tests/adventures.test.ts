import assert from "node:assert/strict";
import test from "node:test";
import { tmpdir } from "node:os";
import path from "node:path";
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
import { collectCreatures } from "../server/adventures/adventure-monsters.ts";
import {
  collectMapEntries,
  MAP_DIMENSION,
} from "../server/adventures/adventure-maps.ts";
import sharp from "sharp";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { sanitizeRichText } from "../server/security/sanitize-rich-text.ts";
import { createTestDatabase, insertUser } from "./helpers/database.ts";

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
  assert.equal(
    renderInline("{@area Character Hook.|009|x} A hook"),
    "<strong>Character Hook.</strong> A hook",
  );
});

test("adventure entries render within the rich-text policy", () => {
  const html = renderEntries([
    { type: "insetReadaloud", entries: ["Read me."] },
    { type: "image", imageType: "map", title: "Big Map" },
    { type: "statblock", name: "Goblin" },
    { type: "hr" },
    {
      type: "list",
      items: [
        {
          type: "item",
          name: "Nested.",
          entries: [{ type: "entries", entries: ["Inner text"] }],
        },
      ],
    },
  ]);
  assert.match(html, /<li><strong>Nested\.<\/strong> <p>Inner text<\/p><\/li>/);
  assert.match(html, /<blockquote><p>Read me\.<\/p><\/blockquote>/);
  assert.match(html, /\(Map: Big Map, not included\)/);
  assert.match(html, /Stat block: Goblin/);
  assert.match(
    sanitizeRichText(html),
    /<blockquote><p>Read me\.<\/p><\/blockquote>/,
  );
});

test("default chapter roles keep introductions as notes and skip back matter", () => {
  assert.equal(defaultChapterRole("Introduction"), "notes");
  assert.equal(defaultChapterRole("Foreword: Ravenloft Revisited"), "notes");
  assert.equal(defaultChapterRole("Chapter 1: Into the Mists"), "session");
  assert.equal(defaultChapterRole("Appendix B: Monsters"), "skip");
  assert.equal(defaultChapterRole("Poster Map"), "skip");
  assert.equal(defaultChapterRole("Credits"), "skip");
});

test("one session per chapter, with the whole chapter in its notes", async () => {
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
  assert.deepEqual(campaign.story, []);

  assert.deepEqual(
    campaign.sessions.map((session) => [session.title, session.status]),
    [
      ["The Cave", "planned"],
      ["The Village", "planned"],
    ],
  );
  const cave = campaign.sessions[0]!.notes;
  // Contents list first, then the text with section headings.
  assert.match(
    cave,
    /^<h3>In this chapter<\/h3><ul><li>Area 1: Entrance<\/li><li>Area 2: Chasm<\/li><\/ul>/,
  );
  assert.match(cave, /<strong>level 1<\/strong>/);
  assert.match(cave, /<h2>Area 1: Entrance<\/h2>/);
  assert.match(
    cave,
    /<blockquote><p>Cold air flows from the cave\.<\/p><\/blockquote>/,
  );
  assert.doesNotMatch(cave, /<font/);
  assert.match(cave, /Four goblins attack\. A DC 12 Perception check/);
  assert.match(cave, /\(Map: Cave Map, not included\)/);
  assert.match(
    cave,
    /<li><strong>Loot\.<\/strong> <span data-rule="item:potion of healing:XDMG">potion of healing<\/span><\/li>/,
  );
  assert.match(cave, /d4: 2–4 · Event: Nothing/);
  assert.match(cave, /<strong>Chasm<\/strong>/);
  assert.match(cave, /Text inside a new entry type\./);
  assert.ok(
    cave.indexOf("<h2>Area 1: Entrance</h2>") <
      cave.indexOf("Area 2: <strong>Chasm"),
  );
  assert.match(campaign.sessions[1]!.notes, /A quiet village/);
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

test("a chapter too long for one note is split over several sessions", () => {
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
    campaign.sessions.map((session) => session.title),
    ["Huge", "Huge (part 2)"],
  );
  assert.ok(
    campaign.sessions.every((session) => session.notes.length <= NOTES_LIMIT),
  );
  assert.match(campaign.sessions[0]!.notes, /Continued in part 2\./);
  assert.match(campaign.sessions[0]!.notes, /In this chapter/);
  assert.doesNotMatch(campaign.sessions[1]!.notes, /In this chapter/);
});

test("creature references are collected once each, with the default source", () => {
  assert.deepEqual(
    collectCreatures([
      "Two {@creature goblin} and a {@creature Goblin|mm|goblins}.",
      { entries: ["{@creature Ogre|XMM} {@creature goblin||boss}"] },
    ]),
    [
      { name: "goblin", source: "MM" },
      { name: "Ogre", source: "XMM" },
    ],
  );
});

test("the preview lists the creatures each chapter refers to", async () => {
  resetLocalAdventures();
  const file = (await readLocalAdventure("TST", fixture))!;
  const chapters = previewAdventure(file).chapters;
  assert.deepEqual(chapters[1]!.creatures, ["goblin|XMM"]);
  assert.deepEqual(chapters[2]!.creatures, [
    "Offline drake|LOCAL",
    "offline wyrmling|LOCAL",
    "Missing beast|LOCAL",
  ]);
});

test("maps are collected per chapter and shown in session and campaign notes", async () => {
  resetLocalAdventures();
  const file = (await readLocalAdventure("TST", fixture))!;
  const preview = previewAdventure(file);
  assert.deepEqual(preview.chapters[1]!.maps, [
    "adventure/TST/cave.webp",
    "adventure/TST/cave-player.webp",
  ]);
  // Artwork without a map type is not a map.
  assert.deepEqual(preview.chapters[2]!.maps, ["adventure/TST/village.webp"]);
  assert.deepEqual(
    collectMapEntries(file.data[1]).map((map) => [map.title, map.player]),
    [
      ["Cave Map", false],
      ["Player Version", true],
    ],
  );

  const maps = new Map([
    [
      "adventure/TST/cave.webp",
      "/api/screenshots/00000000-0000-4000-8000-00000000000a",
    ],
    [
      "adventure/TST/cave-player.webp",
      "/api/screenshots/00000000-0000-4000-8000-00000000000b",
    ],
  ]);
  const campaign = validatePortableCampaign(
    buildAdventureCampaign(file, [], undefined, maps),
  );
  const cave = sanitizeRichText(campaign.sessions[0]!.notes);
  assert.match(
    cave,
    /<figure><img src="\/api\/screenshots\/00000000-0000-4000-8000-00000000000a" alt="Cave Map" \/?><figcaption>Cave Map<\/figcaption><\/figure>/,
  );
  assert.match(cave, /<figcaption>Cave Map \(player version\)<\/figcaption>/);
  assert.match(cave, /00000000000b/);
  assert.doesNotMatch(cave, /not included/);
  // A map that was not stored, and artwork, keep their note.
  const village = campaign.sessions[1]!.notes;
  assert.match(village, /\(Map: Village Map, not included\)/);
  assert.match(village, /\(Image: Village Elder, not included\)/);
  // The campaign notes end with every DM map and its session.
  const notes = sanitizeRichText(campaign.campaign.notes);
  assert.match(notes, /<h2>Maps<\/h2>/);
  assert.match(
    notes,
    /<figure><img src="\/api\/screenshots\/00000000-0000-4000-8000-00000000000a" alt="Cave Map" \/?><figcaption>Cave Map \(session “The Cave”\)<\/figcaption><\/figure>/,
  );
  assert.doesNotMatch(notes, /00000000000b/);
  assert.match(notes, /Maps are in the session notes/);

  // Without stored maps nothing changes.
  const plainCampaign = buildAdventureCampaign(file);
  assert.match(
    plainCampaign.sessions[0]!.notes,
    /\(Map: Cave Map, not included\)/,
  );
  assert.doesNotMatch(plainCampaign.campaign.notes, /<h2>Maps<\/h2>/);
});

test("the API lists adventures and creates a campaign the caller owns", async () => {
  resetLocalAdventures();
  const previous = process.env.DM_COMMAND_TABLE_5ETOOLS_PATH;
  process.env.DM_COMMAND_TABLE_5ETOOLS_PATH = fixture;
  const previousUploads = process.env.DM_COMMAND_TABLE_UPLOAD_PATH;
  const uploads = mkdtempSync(path.join(tmpdir(), "dmct-adventure-uploads-"));
  process.env.DM_COMMAND_TABLE_UPLOAD_PATH = uploads;
  const database = createTestDatabase();
  try {
    insertUser(database, {
      id: userId,
      username: "dm",
      displayName: "dm",
      createdAt: 1,
    });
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
    assert.equal(
      ((await preview.json()) as { mapsAvailable: boolean }).mapsAvailable,
      true,
    );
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
    ).json()) as { story: unknown[] };
    assert.equal(story.story.length, 0);
    const noMonsters = (await (
      await call("GET", `campaigns/${campaign.id}/monsters`)
    ).json()) as { monsters: unknown[] };
    assert.equal(noMonsters.monsters.length, 0);

    // With monsters: the included chapters' creatures, with tokens.
    const withMonsters = await call("POST", "adventures/TST/campaign", {
      monsters: true,
    });
    assert.equal(withMonsters.status, 201);
    const body = (await withMonsters.json()) as {
      campaign: { id: string };
      monsters: { imported: number; missing: string[]; withoutToken: number };
    };
    assert.deepEqual(body.monsters, {
      imported: 2,
      missing: ["goblin", "Missing beast"],
      withoutToken: 0,
    });
    const bestiary = (await (
      await call("GET", `campaigns/${body.campaign.id}/monsters`)
    ).json()) as {
      monsters: {
        name: string;
        source: string;
        token: string;
        hitPoints: number;
      }[];
    };
    const byName = Object.fromEntries(
      bestiary.monsters.map((monster) => [monster.name, monster]),
    );
    assert.deepEqual(Object.keys(byName).sort(), [
      "Offline drake",
      "Offline wyrmling",
    ]);
    assert.equal(byName["Offline drake"]!.source, "LOCAL");
    assert.equal(byName["Offline drake"]!.hitPoints, 42);
    assert.match(byName["Offline drake"]!.token, /\/api\/screenshots\//);
    assert.equal(byName["Offline wyrmling"]!.token, "");

    // With maps: stored once each in batches, shrunk, and shown in the notes.
    const before = readdirSync(uploads).length;
    assert.equal(
      (
        await call("POST", "adventures/TST/maps", {
          paths: Array.from({ length: 7 }, (_, n) => `x${n}.webp`),
        })
      ).status,
      400,
    );
    const batch = await call("POST", "adventures/TST/maps", {
      paths: [
        "adventure/TST/cave.webp",
        "adventure/TST/cave-player.webp",
        "adventure/TST/village.webp",
        "../../etc/passwd.webp",
      ],
    });
    assert.equal(batch.status, 200);
    const storedMaps = (await batch.json()) as {
      images: Record<string, string>;
      stored: number;
      missing: number;
      failed: number;
      error: string | null;
    };
    assert.deepEqual(
      { ...storedMaps, images: Object.keys(storedMaps.images) },
      {
        images: ["adventure/TST/cave.webp", "adventure/TST/cave-player.webp"],
        stored: 2,
        // The village map is not in the local copy; the last is no map of this adventure.
        missing: 2,
        failed: 0,
        error: null,
      },
    );
    const stored = readdirSync(uploads).filter((name) =>
      name.endsWith(".webp"),
    );
    assert.equal(readdirSync(uploads).length - before, 2);
    const largest = Math.max(
      ...(await Promise.all(
        stored.map(async (name) => {
          const { width = 0, height = 0 } = await sharp(
            readFileSync(path.join(uploads, name)),
          ).metadata();
          return Math.max(width, height);
        }),
      )),
    );
    assert.equal(largest, MAP_DIMENSION);
    // The adventure's square grid (150 px at scene scale 2) is kept for
    // printing, scaled to the stored size (3000 → 2560 px); the player
    // version gives none here.
    const gridOf = (url: string | undefined) =>
      (
        database
          .prepare("SELECT map_grid AS grid FROM screenshots WHERE id=?")
          .get(url!.split("/").pop()!) as { grid: string | null }
      ).grid;
    assert.deepEqual(
      JSON.parse(gridOf(storedMaps.images["adventure/TST/cave.webp"])!),
      { size: 64, offsetX: 4.27, offsetY: 8.53 },
    );
    assert.equal(
      gridOf(storedMaps.images["adventure/TST/cave-player.webp"]),
      null,
    );
    const withMaps = await call("POST", "adventures/TST/campaign", {
      maps: {
        ...storedMaps.images,
        "adventure/OTHER/x.webp": storedMaps.images["adventure/TST/cave.webp"],
      },
    });
    assert.equal(withMaps.status, 201);
    const mapped = (await withMaps.json()) as { campaign: { id: string } };
    assert.equal(
      (
        await call("POST", "adventures/TST/campaign", {
          maps: { "adventure/TST/cave.webp": "https://example.com/x.webp" },
        })
      ).status,
      400,
    );
    const mappedSessions = (await (
      await call("GET", `campaigns/${mapped.campaign.id}/sessions`)
    ).json()) as { sessions: { title: string; notes: string }[] };
    const caveSession = mappedSessions.sessions.find(
      (session) => session.title === "The Cave",
    )!;
    const images = [
      ...caveSession.notes.matchAll(/src="(\/api\/screenshots\/[0-9a-f-]+)"/g),
    ].map((match) => match[1]!);
    assert.equal(images.length, 2);
    // The campaign references the stored maps, so members can open them.
    const referenced = database
      .prepare(
        "SELECT DISTINCT screenshot_id AS id FROM screenshot_references WHERE campaign_id=?",
      )
      .all(mapped.campaign.id) as { id: string }[];
    assert.deepEqual(
      referenced.map((row) => `/api/screenshots/${row.id}`).sort(),
      [...new Set(images)].sort(),
    );
    // Copying the maps again reuses the stored images.
    const again = await call("POST", "adventures/TST/maps", {
      paths: ["adventure/TST/cave.webp"],
    });
    assert.equal(
      ((await again.json()) as { images: Record<string, string> }).images[
        "adventure/TST/cave.webp"
      ],
      storedMaps.images["adventure/TST/cave.webp"],
    );
    assert.equal(readdirSync(uploads).length - before, 2);
    // Parallel batches share the image decode slots and wait for them
    // instead of failing with "Image processing is busy".
    const parallel = await Promise.all(
      Array.from({ length: 4 }, () =>
        call("POST", "adventures/TST/maps", {
          paths: ["adventure/TST/cave.webp", "adventure/TST/cave-player.webp"],
        }).then(
          (reply) =>
            reply.json() as Promise<{ stored: number; failed: number }>,
        ),
      ),
    );
    assert.deepEqual(
      parallel.map(({ stored, failed }) => ({ stored, failed })),
      Array.from({ length: 4 }, () => ({ stored: 2, failed: 0 })),
    );
    assert.equal(readdirSync(uploads).length - before, 2);
  } finally {
    database.close();
    if (previous === undefined)
      delete process.env.DM_COMMAND_TABLE_5ETOOLS_PATH;
    else process.env.DM_COMMAND_TABLE_5ETOOLS_PATH = previous;
    if (previousUploads === undefined)
      delete process.env.DM_COMMAND_TABLE_UPLOAD_PATH;
    else process.env.DM_COMMAND_TABLE_UPLOAD_PATH = previousUploads;
    rmSync(uploads, { recursive: true, force: true });
    resetLocalAdventures();
  }
});
