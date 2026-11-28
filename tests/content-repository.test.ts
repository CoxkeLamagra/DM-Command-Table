import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { runMigrations } from "../db/migrations.ts";
import { createCampaignRepository } from "../server/campaigns/campaign-repository.ts";
import { createContentRepository } from "../server/content/content-repository.ts";
import { RevisionConflictError } from "../server/http/conflicts.ts";

function fixture() {
  const database = new DatabaseSync(":memory:");
  database.exec("PRAGMA foreign_keys = ON");
  runMigrations(database);
  const now = Date.now();
  database
    .prepare(
      `INSERT INTO users
      (id, display_name, username, password_hash, is_admin, created_at, updated_at)
     VALUES ('owner', 'Owner', 'owner', 'hash', 1, ?, ?)`,
    )
    .run(now, now);
  const campaign = createCampaignRepository(database).create("owner", {
    name: "Campaign",
  });
  return { database, campaign, content: createContentRepository(database) };
}

test("players and sessions are revisioned resources", () => {
  const { database, campaign, content } = fixture();
  const player = content.createPlayer(campaign.id, "owner", {
    name: "Minsc",
    race: "Human",
    className: "Ranger",
    level: 5,
    hitPoints: 45,
    armorClass: 16,
    notes: "Boo included",
  });
  assert.equal(player.revision, 1);
  const changed = content.updatePlayer(campaign.id, "owner", player.id, 1, {
    ...player,
    level: 6,
  });
  assert.equal(changed.level, 6);
  assert.equal(changed.revision, 2);
  assert.throws(
    () => content.updatePlayer(campaign.id, "owner", player.id, 1, changed),
    RevisionConflictError,
  );

  const session = content.createSession(campaign.id, "owner", {
    title: "Arrival",
    date: "2026-09-28",
    notes: "Notes",
    status: "planned",
    sortOrder: 0,
  });
  assert.deepEqual(content.listSessions(campaign.id, "owner"), [session]);
  database.close();
});

test("story links are deduplicated and constrained to the campaign", () => {
  const { database, campaign, content } = fixture();
  const first = content.createSession(campaign.id, "owner", {
    title: "First",
    date: "2026-09-28",
    notes: "",
    status: "happened",
    sortOrder: 0,
  });
  const second = content.createSession(campaign.id, "owner", {
    title: "Second",
    date: "2026-10-05",
    notes: "",
    status: "planned",
    sortOrder: 1,
  });
  const beat = content.createStoryBeat(campaign.id, "owner", {
    title: "The reveal",
    chapter: "I",
    details: "A secret",
    status: "active",
    sortOrder: 0,
    sessionIds: [first.id, second.id, first.id],
  });
  assert.deepEqual(beat.sessionIds, [first.id, second.id].sort());
  content.deleteSession(campaign.id, "owner", first.id);
  assert.deepEqual(content.listStory(campaign.id, "owner")[0]?.sessionIds, [
    second.id,
  ]);
  database.close();
});

test("story collection reads keep query count constant and links campaign-scoped and ordered", () => {
  const { database, campaign, content } = fixture();
  let reads = 0;
  const prepare = database.prepare.bind(database);
  database.prepare = (sql: string) => {
    const prepared = prepare(sql);
    return new Proxy(prepared, {
      get(target, property) {
        const value = Reflect.get(target, property);
        if (typeof value !== "function") return value;
        return (...args: unknown[]) => {
          if (["all", "get", "iterate"].includes(String(property))) reads++;
          return value.apply(target, args);
        };
      },
    });
  };
  try {
    const session = (title: string) =>
      content.createSession(campaign.id, "owner", {
        title,
        date: "",
        notes: "",
        status: "planned",
        sortOrder: 0,
      });
    const first = session("First"),
      second = session("Second");
    const story = (title: string, sessionIds: string[]) =>
      content.createStoryBeat(campaign.id, "owner", {
        title,
        chapter: "",
        details: "<p>Notes</p>",
        status: "planned",
        sortOrder: 0,
        sessionIds,
      });
    const initial = story("Linked", [second.id, first.id]);
    reads = 0;
    assert.equal(content.listStory(campaign.id, "owner").length, 1);
    const smallReads = reads;
    for (let i = 0; i < 30; i++) story(`Beat ${i}`, i % 2 ? [first.id] : []);
    const other = createCampaignRepository(database).create("owner", {
      name: "Other",
    });
    content.createStoryBeat(other.id, "owner", {
      title: "Other campaign",
      chapter: "",
      details: "",
      status: "planned",
      sortOrder: 0,
      sessionIds: [],
    });
    reads = 0;
    const result = content.listStory(campaign.id, "owner");
    assert.equal(
      reads,
      smallReads,
      "one link query per collection, regardless of story count",
    );
    assert.equal(result.length, 31);
    assert.deepEqual(
      result.find(({ id }) => id === initial.id)?.sessionIds,
      [first.id, second.id].sort(),
    );
    assert.equal(
      result.some(({ title }) => title === "Other campaign"),
      false,
    );
    assert.ok(result.some(({ sessionIds }) => sessionIds.length === 0));
    content.deleteSession(campaign.id, "owner", second.id);
    assert.deepEqual(
      content
        .listStory(campaign.id, "owner")
        .find(({ id }) => id === initial.id)?.sessionIds,
      [first.id],
    );
  } finally {
    database.close();
  }
});

test("player, session and story writes share audit, search and image bookkeeping", () => {
  const { database, campaign, content } = fixture();
  const image = "11111111-2222-4333-8444-555555555555";
  database
    .prepare(
      "INSERT INTO screenshots (id,filename,original_name,mime_type,size,uploaded_by,created_at) VALUES (?,?,?,?,?,?,?)",
    )
    .run(image, `${image}.webp`, "map.png", "image/webp", 10, "owner", 1);
  const html = `<p>Seen <img src="/api/screenshots/${image}" alt=""></p>`;
  const audit = (id: string) =>
    database
      .prepare(
        "SELECT resource_type AS type, action FROM audit_events WHERE resource_id = ? ORDER BY id",
      )
      .all(id)
      .map((row) => ({ ...row }));
  const search = (id: string) =>
    database
      .prepare(
        "SELECT resource_type AS type, title, content FROM search_index WHERE resource_id = ?",
      )
      .all(id)
      .map((row) => ({ ...row }));
  const images = (id: string) =>
    database
      .prepare(
        "SELECT resource_type AS type FROM screenshot_references WHERE resource_id = ?",
      )
      .all(id)
      .map((row) => ({ ...row }));
  const revision = () =>
    (
      database
        .prepare("SELECT revision FROM campaigns WHERE id = ?")
        .get(campaign.id) as { revision: number }
    ).revision;

  const startRevision = revision();
  const player = content.createPlayer(campaign.id, "owner", {
    name: "Minsc",
    race: "Human",
    className: "Ranger",
    level: 5,
    hitPoints: 45,
    armorClass: 16,
    notes: html,
  });
  const updatedPlayer = content.updatePlayer(
    campaign.id,
    "owner",
    player.id,
    1,
    {
      ...player,
      name: "Minsc & Boo",
      notes: "<p>No image</p>",
    },
  );
  assert.equal(updatedPlayer.revision, 2);
  assert.deepEqual(search(player.id), [
    {
      type: "player",
      title: "Minsc & Boo",
      content: "Human Ranger <p>No image</p>",
    },
  ]);
  assert.deepEqual(images(player.id), []);

  const session = content.createSession(campaign.id, "owner", {
    title: "Arrival",
    date: "2026-09-28",
    notes: html,
    status: "planned",
    sortOrder: 0,
  });
  assert.deepEqual(images(session.id), [{ type: "session" }]);
  assert.deepEqual(search(session.id), [
    { type: "session", title: "Arrival", content: `2026-09-28 ${html}` },
  ]);

  const beat = content.createStoryBeat(campaign.id, "owner", {
    title: "The reveal",
    chapter: "I",
    details: html,
    status: "planned",
    sortOrder: 0,
    sessionIds: [session.id],
  });
  assert.deepEqual(images(beat.id), [{ type: "story_beat" }]);
  assert.deepEqual(search(beat.id), [
    { type: "story", title: "The reveal", content: `I ${html}` },
  ]);
  assert.throws(
    () =>
      content.updateStoryBeat(campaign.id, "owner", beat.id, 7, {
        ...beat,
        title: "Stale",
      }),
    (error: unknown) =>
      error instanceof RevisionConflictError &&
      error.resourceType === "story beat" &&
      error.actualRevision === 1,
  );

  content.deletePlayer(campaign.id, "owner", player.id);
  content.deleteStoryBeat(campaign.id, "owner", beat.id);
  content.deleteSession(campaign.id, "owner", session.id);
  for (const id of [player.id, session.id, beat.id]) {
    assert.deepEqual(search(id), []);
    assert.deepEqual(images(id), []);
  }
  assert.deepEqual(audit(player.id), [
    { type: "player", action: "created" },
    { type: "player", action: "updated" },
    { type: "player", action: "deleted" },
  ]);
  assert.deepEqual(audit(session.id), [
    { type: "session", action: "created" },
    { type: "session", action: "deleted" },
  ]);
  assert.deepEqual(audit(beat.id), [
    { type: "story_beat", action: "created" },
    { type: "story_beat", action: "deleted" },
  ]);
  assert.equal(revision(), startRevision + 7);
  assert.throws(
    () => content.deletePlayer(campaign.id, "owner", player.id),
    /player .* was not found/,
  );
  database.close();
});
