import type {
  Session,
  SessionTemplate,
  StoryBeat,
} from "../../domain/types.ts";
import {
  draftKey,
  readDraft,
  type DraftStorage,
} from "../shared/draft-storage.ts";
import { nextSession } from "../shared/next-session.ts";

/**
 * Pure state rules for the Sessions screen: which cards are open, story links,
 * draft recovery and templates. Kept free of React so the unit tests cover
 * them directly.
 */

export type NewSession = Pick<
  Session,
  "title" | "date" | "notes" | "status" | "sortOrder"
>;

/** A copy of `ids` with `id` added. */
export function withId(ids: Set<string>, id: string): Set<string> {
  return new Set(ids).add(id);
}

/** A copy of `ids` without `id`, or `ids` itself when it was not there. */
export function withoutId(ids: Set<string>, id: string): Set<string> {
  if (!ids.has(id)) return ids;
  const next = new Set(ids);
  next.delete(id);
  return next;
}

/** A copy of `ids` with `id` added when `present`, removed otherwise. */
export function settingId(
  ids: Set<string>,
  id: string,
  present: boolean,
): Set<string> {
  if (ids.has(id) === present) return ids;
  return present ? withId(ids, id) : withoutId(ids, id);
}

/** A copy of `ids` with `id` added when absent, removed when present. */
export function toggleId(ids: Set<string>, id: string): Set<string> {
  return settingId(ids, id, !ids.has(id));
}

/** Story beats linked to one session. */
export function linkedStories(story: StoryBeat[], sessionId: string) {
  return story.filter((beat) => beat.sessionIds.includes(sessionId));
}

/** Story beats with links to a deleted session removed. */
export function unlinkSession(
  story: StoryBeat[],
  sessionId: string,
): StoryBeat[] {
  return story.map((beat) => ({
    ...beat,
    sessionIds: beat.sessionIds.filter((id) => id !== sessionId),
  }));
}

/**
 * Validates recovered session drafts before they replace what was loaded:
 * each must be a session that still exists.
 */
export function checkSessionDrafts(
  values: unknown,
  sessions: Session[],
): Session[] {
  if (
    !Array.isArray(values) ||
    values.some(
      (value) =>
        typeof value?.id !== "string" || typeof value.notes !== "string",
    )
  )
    throw new Error("Invalid draft");
  if (values.some((value) => !sessions.some(({ id }) => id === value.id)))
    throw new Error(
      "A session was removed. Download this draft to recover its text.",
    );
  return values as Session[];
}

/** Sessions with any recovered drafts swapped in. */
export function applySessionDrafts(
  sessions: Session[],
  drafts: Session[],
): Session[] {
  return sessions.map(
    (item) => drafts.find(({ id }) => id === item.id) ?? item,
  );
}

/** The session the play view opens: the one asked for, else the next one. */
export function playTarget(
  sessions: Session[],
  preferredId?: string,
): string | undefined {
  return (
    sessions.find(({ id }) => id === preferredId) ??
    nextSession(sessions) ??
    sessions[0]
  )?.id;
}

/** Whether unsaved prepared encounters of a session wait in this browser. */
export function hasPreparedDraft(
  storage: () => DraftStorage,
  userId: string | null,
  campaignId: string,
  sessionId: string,
): boolean {
  // `storage` is a getter: reading `localStorage` itself can throw.
  try {
    return (
      !!userId &&
      !!readDraft(
        storage(),
        draftKey(userId, campaignId, `prepared:${sessionId}`),
      )
    );
  } catch {
    return false;
  }
}

/** Today as `YYYY-MM-DD`, the default date of a new session. */
export function today(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function blankSession(sortOrder: number, date = today()): NewSession {
  return {
    title: "New session",
    date,
    notes: "",
    status: "planned",
    sortOrder,
  };
}

/** What a session template stores: the title and the notes. */
export function templateContent(session: Pick<Session, "title" | "notes">) {
  return JSON.stringify({ title: session.title, notes: session.notes });
}

/** A new planned session from a template; throws on an unreadable template. */
export function sessionFromTemplate(
  template: SessionTemplate,
  sortOrder: number,
  date = today(),
): NewSession {
  const value = JSON.parse(template.content) as Partial<Session>;
  return {
    title: value.title || template.name,
    date,
    notes: value.notes ?? "",
    status: "planned",
    sortOrder,
  };
}
