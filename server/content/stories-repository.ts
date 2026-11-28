import { statement } from "../../db/statements.ts";
import { sanitizeRichText } from "../security/sanitize-rich-text.ts";
import type { DatabaseSync } from "node:sqlite";
import { runTransaction } from "../../db/transaction.ts";
import {
  requireCampaignEdit,
  requireCampaignRead,
} from "../campaigns/access.ts";
import { ResourceNotFoundError } from "../http/conflicts.ts";
import type { StoryBeat } from "../../domain/types.ts";
import { withTimestamps } from "../support/resource-persistence.ts";
import {
  STORY_RECORD,
  assertRecordUpdated,
  deleteContentRecord,
  recordSaved,
  type ContentRecordWrite,
} from "./record-persistence.ts";

type StoryRow = Omit<StoryBeat, "sessionIds" | "createdAt" | "updatedAt"> & {
  createdAt: number;
  updatedAt: number;
};
type StoryInput = Pick<
  StoryBeat,
  "title" | "chapter" | "details" | "status" | "sortOrder" | "sessionIds"
>;

const STORY_COLUMNS = `id, campaign_id AS campaignId, title, chapter, details, status,
            sort_order AS sortOrder, revision,
            created_at AS createdAt, updated_at AS updatedAt`;

export function createStoryRepository(database: DatabaseSync) {
  // The search entry keeps indexing the submitted details, as before.
  const write = (
    campaignId: string,
    actorUserId: string,
    id: string,
    input: StoryInput,
    richText: string,
  ): ContentRecordWrite => ({
    campaignId,
    actorUserId,
    id,
    search: {
      title: input.title,
      content: `${input.chapter} ${input.details}`,
    },
    richText,
  });
  return {
    listStory(campaignId: string, actorUserId: string): StoryBeat[] {
      requireCampaignRead(database, campaignId, actorUserId);
      // Aggregate ordered links in SQLite to avoid per-record driver calls and
      // materializing a separate JavaScript object for every relationship.
      const rows = statement(
        database,
        `SELECT b.id, b.campaign_id AS campaignId, b.title, b.chapter, b.details, b.status,
                b.sort_order AS sortOrder, b.revision,
                b.created_at AS createdAt, b.updated_at AS updatedAt,
                (SELECT json_group_array(session_id) FROM
                  (SELECT session_id FROM story_session_links
                   WHERE story_beat_id = b.id ORDER BY session_id)) AS sessionIds
           FROM story_beats b WHERE b.campaign_id = ?
          ORDER BY b.sort_order, b.id`,
      ).all(campaignId) as Array<StoryRow & { sessionIds: string }>;
      return rows.map(({ sessionIds, ...row }) => ({
        ...toStory(row),
        sessionIds: JSON.parse(sessionIds) as string[],
      }));
    },
    createStoryBeat(
      campaignId: string,
      actorUserId: string,
      input: StoryInput,
    ): StoryBeat {
      requireCampaignEdit(database, campaignId, actorUserId);
      const safeText = sanitizeRichText(input.details ?? "");
      const id = crypto.randomUUID();
      const now = Date.now();
      runTransaction(database, () => {
        statement(
          database,
          `INSERT INTO story_beats
            (id, campaign_id, title, chapter, details, status, sort_order,
             revision, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        ).run(
          id,
          campaignId,
          input.title,
          input.chapter,
          safeText,
          input.status,
          input.sortOrder,
          now,
          now,
        );
        replaceStoryLinks(database, campaignId, id, input.sessionIds);
        recordSaved(
          database,
          STORY_RECORD,
          "created",
          write(campaignId, actorUserId, id, input, safeText),
        );
      });
      return getStory(database, id);
    },
    updateStoryBeat(
      campaignId: string,
      actorUserId: string,
      id: string,
      expectedRevision: number,
      input: StoryInput,
    ): StoryBeat {
      requireCampaignEdit(database, campaignId, actorUserId);
      const safeText = sanitizeRichText(input.details ?? "");
      const change = write(campaignId, actorUserId, id, input, safeText);
      runTransaction(database, () => {
        const result = statement(
          database,
          `UPDATE story_beats SET title = ?, chapter = ?, details = ?, status = ?,
             sort_order = ?, revision = revision + 1, updated_at = ?
           WHERE id = ? AND campaign_id = ? AND revision = ?`,
        ).run(
          input.title,
          input.chapter,
          safeText,
          input.status,
          input.sortOrder,
          Date.now(),
          id,
          campaignId,
          expectedRevision,
        );
        assertRecordUpdated(
          database,
          STORY_RECORD,
          change,
          expectedRevision,
          result.changes,
        );
        replaceStoryLinks(database, campaignId, id, input.sessionIds);
        recordSaved(database, STORY_RECORD, "updated", change);
      });
      return getStory(database, id);
    },
    deleteStoryBeat(campaignId: string, actorUserId: string, id: string): void {
      requireCampaignEdit(database, campaignId, actorUserId);
      deleteContentRecord(database, STORY_RECORD, campaignId, actorUserId, id);
    },
  };
}
function replaceStoryLinks(
  database: DatabaseSync,
  campaignId: string,
  storyBeatId: string,
  sessionIds: string[],
): void {
  statement(
    database,
    "DELETE FROM story_session_links WHERE story_beat_id = ?",
  ).run(storyBeatId);
  const uniqueIds = [...new Set(sessionIds)];
  const valid = statement(
    database,
    "SELECT id FROM sessions WHERE id = ? AND campaign_id = ? LIMIT 1",
  );
  const insert = statement(
    database,
    "INSERT INTO story_session_links (story_beat_id, session_id) VALUES (?, ?)",
  );
  for (const sessionId of uniqueIds) {
    if (!valid.get(sessionId, campaignId))
      throw new ResourceNotFoundError("session", sessionId);
    insert.run(storyBeatId, sessionId);
  }
}

function getStory(database: DatabaseSync, id: string): StoryBeat {
  const row = statement(
    database,
    `SELECT ${STORY_COLUMNS}
       FROM story_beats WHERE id = ?`,
  ).get(id) as StoryRow | undefined;
  if (!row) throw new ResourceNotFoundError("story beat", id);
  const sessionIds = (
    statement(
      database,
      "SELECT session_id AS sessionId FROM story_session_links WHERE story_beat_id = ? ORDER BY session_id",
    ).all(id) as Array<{ sessionId: string }>
  ).map(({ sessionId }) => sessionId);
  return { ...toStory(row), sessionIds };
}

function toStory(row: StoryRow): Omit<StoryBeat, "sessionIds"> {
  return withTimestamps(row);
}
