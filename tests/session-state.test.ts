import assert from "node:assert/strict";
import test from "node:test";
import { draftKey, writeDraft } from "../features/shared/draft-storage.ts";
import {
  applySessionDrafts,
  blankSession,
  checkSessionDrafts,
  hasPreparedDraft,
  linkedStories,
  playTarget,
  sessionFromTemplate,
  settingId,
  templateContent,
  today,
  toggleId,
  unlinkSession,
  withId,
  withoutId,
} from "../features/sessions/session-state.ts";
import type { Session, SessionTemplate, StoryBeat } from "../domain/types.ts";

const session = (id: string, values: Partial<Session> = {}): Session => ({
  id,
  campaignId: "c",
  title: id,
  date: "",
  notes: "",
  status: "planned",
  sortOrder: 0,
  revision: 1,
  createdAt: "",
  updatedAt: "",
  ...values,
});
const beat = (id: string, sessionIds: string[]) =>
  ({ id, title: id, sessionIds }) as unknown as StoryBeat;

function memoryStorage() {
  const entries = new Map<string, string>();
  return {
    get length() {
      return entries.size;
    },
    key: (index: number) => [...entries.keys()][index] ?? null,
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => void entries.set(key, value),
    removeItem: (key: string) => void entries.delete(key),
  };
}

test("set helpers copy, and keep the same set when nothing changes", () => {
  const ids = new Set(["a"]);
  assert.deepEqual([...withId(ids, "b")], ["a", "b"]);
  assert.deepEqual([...ids], ["a"], "input is not mutated");
  assert.equal(withoutId(ids, "missing"), ids);
  assert.deepEqual([...withoutId(ids, "a")], []);
  assert.equal(settingId(ids, "a", true), ids);
  assert.equal(settingId(ids, "b", false), ids);
  assert.deepEqual([...settingId(ids, "a", false)], []);
  assert.deepEqual([...toggleId(ids, "a")], []);
  assert.deepEqual([...toggleId(ids, "b")], ["a", "b"]);
});

test("story links follow their sessions", () => {
  const story = [beat("x", ["s1", "s2"]), beat("y", ["s2"]), beat("z", [])];
  assert.deepEqual(
    linkedStories(story, "s2").map(({ id }) => id),
    ["x", "y"],
  );
  assert.deepEqual(linkedStories(story, "s3"), []);
  assert.deepEqual(
    unlinkSession(story, "s2").map(({ sessionIds }) => sessionIds),
    [["s1"], [], []],
  );
});

test("recovered drafts must be sessions that still exist", () => {
  const sessions = [session("a"), session("b")];
  const draft = { ...session("b"), notes: "<p>draft</p>" };
  assert.deepEqual(checkSessionDrafts([draft], sessions), [draft]);
  assert.throws(() => checkSessionDrafts({}, sessions), /Invalid draft/);
  assert.throws(
    () => checkSessionDrafts([{ id: "a" }], sessions),
    /Invalid draft/,
  );
  assert.throws(
    () => checkSessionDrafts([{ ...draft, id: "gone" }], sessions),
    /A session was removed/,
  );
  assert.deepEqual(
    applySessionDrafts(sessions, [draft]).map(({ notes }) => notes),
    ["", "<p>draft</p>"],
  );
});

test("the play view opens the requested session, else the next one", () => {
  const sessions = [
    session("done", { status: "happened", date: "2026-01-01" }),
    session("later", { date: "2026-03-01" }),
    session("soon", { date: "2026-02-01" }),
  ];
  assert.equal(playTarget(sessions, "done"), "done");
  assert.equal(playTarget(sessions, "missing"), "soon");
  assert.equal(playTarget(sessions), "soon");
  assert.equal(playTarget([session("old", { status: "happened" })]), "old");
  assert.equal(playTarget([]), undefined);
});

test("sessions with unsaved prepared encounters open on Encounters", () => {
  const storage = memoryStorage();
  writeDraft(storage, draftKey("u", "c", "prepared:s1"), [{ id: "e" }]);
  assert.equal(
    hasPreparedDraft(() => storage, "u", "c", "s1"),
    true,
  );
  assert.equal(
    hasPreparedDraft(() => storage, "u", "c", "s2"),
    false,
  );
  assert.equal(
    hasPreparedDraft(() => storage, null, "c", "s1"),
    false,
  );
  assert.equal(
    hasPreparedDraft(
      () => {
        throw new Error("storage disabled");
      },
      "u",
      "c",
      "s1",
    ),
    false,
  );
});

test("new sessions and templates", () => {
  assert.equal(today(new Date("2026-12-03T23:00:00Z")), "2026-12-03");
  assert.deepEqual(blankSession(4, "2026-12-03"), {
    title: "New session",
    date: "2026-12-03",
    notes: "",
    status: "planned",
    sortOrder: 4,
  });
  const template = {
    id: "t",
    name: "Dungeon night",
    content: templateContent({ title: "Delve", notes: "<p>Plan</p>" }),
  } as SessionTemplate;
  assert.deepEqual(sessionFromTemplate(template, 2, "2026-12-03"), {
    title: "Delve",
    date: "2026-12-03",
    notes: "<p>Plan</p>",
    status: "planned",
    sortOrder: 2,
  });
  assert.equal(
    sessionFromTemplate({ ...template, content: "{}" }, 0).title,
    "Dungeon night",
  );
  assert.throws(() =>
    sessionFromTemplate({ ...template, content: "not json" }, 0),
  );
});
