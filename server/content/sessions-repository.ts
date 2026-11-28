import { statement } from "../../db/statements.ts";
import { sanitizeRichText } from "../security/sanitize-rich-text.ts";
import type { DatabaseSync } from "node:sqlite";
import { runTransaction } from "../../db/transaction.ts";
import {
  requireCampaignEdit,
  requireCampaignRead,
} from "../campaigns/access.ts";
import { ResourceNotFoundError } from "../http/conflicts.ts";
import type { Session } from "../../domain/types.ts";
import { withTimestamps } from "../support/resource-persistence.ts";
import {
  SESSION_RECORD,
  assertRecordUpdated,
  deleteContentRecord,
  recordSaved,
  type ContentRecordWrite,
} from "./record-persistence.ts";

type SessionRow = Omit<Session, "createdAt" | "updatedAt"> & {
  createdAt: number;
  updatedAt: number;
};
type SessionInput = Pick<
  Session,
  "title" | "date" | "notes" | "status" | "sortOrder"
>;

const SESSION_COLUMNS = `id, campaign_id AS campaignId, title, session_date AS date, notes,
            status, sort_order AS sortOrder, revision,
            created_at AS createdAt, updated_at AS updatedAt`;

export function createSessionRepository(database: DatabaseSync) {
  // The search entry keeps indexing the submitted notes, as before.
  const write = (
    campaignId: string,
    actorUserId: string,
    id: string,
    input: SessionInput,
    richText: string,
  ): ContentRecordWrite => ({
    campaignId,
    actorUserId,
    id,
    search: { title: input.title, content: `${input.date} ${input.notes}` },
    richText,
  });
  return {
    listSessions(campaignId: string, actorUserId: string): Session[] {
      requireCampaignRead(database, campaignId, actorUserId);
      return (
        statement(
          database,
          `SELECT ${SESSION_COLUMNS}
           FROM sessions WHERE campaign_id = ?
          ORDER BY session_date DESC, sort_order, id`,
        ).all(campaignId) as SessionRow[]
      ).map(toSession);
    },
    createSession(
      campaignId: string,
      actorUserId: string,
      input: SessionInput,
    ): Session {
      requireCampaignEdit(database, campaignId, actorUserId);
      const safeText = sanitizeRichText(input.notes ?? "");
      const id = crypto.randomUUID();
      const now = Date.now();
      runTransaction(database, () => {
        statement(
          database,
          `INSERT INTO sessions
          (id, campaign_id, title, session_date, notes, status, sort_order,
           revision, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        ).run(
          id,
          campaignId,
          input.title,
          input.date,
          safeText,
          input.status,
          input.sortOrder,
          now,
          now,
        );
        recordSaved(
          database,
          SESSION_RECORD,
          "created",
          write(campaignId, actorUserId, id, input, safeText),
        );
      });
      return getSession(database, id);
    },
    updateSession(
      campaignId: string,
      actorUserId: string,
      id: string,
      expectedRevision: number,
      input: SessionInput,
    ): Session {
      requireCampaignEdit(database, campaignId, actorUserId);
      const safeText = sanitizeRichText(input.notes ?? "");
      const change = write(campaignId, actorUserId, id, input, safeText);
      runTransaction(database, () => {
        const result = statement(
          database,
          `UPDATE sessions SET title = ?, session_date = ?, notes = ?, status = ?,
           sort_order = ?, revision = revision + 1, updated_at = ?
         WHERE id = ? AND campaign_id = ? AND revision = ?`,
        ).run(
          input.title,
          input.date,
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
          SESSION_RECORD,
          change,
          expectedRevision,
          result.changes,
        );
        recordSaved(database, SESSION_RECORD, "updated", change);
      });
      return getSession(database, id);
    },
    deleteSession(campaignId: string, actorUserId: string, id: string): void {
      requireCampaignEdit(database, campaignId, actorUserId);
      deleteContentRecord(
        database,
        SESSION_RECORD,
        campaignId,
        actorUserId,
        id,
        () => {
          // Prepared encounters cascade with the session; release their images.
          statement(
            database,
            `DELETE FROM screenshot_references
            WHERE campaign_id = ? AND resource_type = 'prepared_encounter'
              AND resource_id IN (SELECT id FROM prepared_encounters WHERE session_id = ?)`,
          ).run(campaignId, id);
        },
      );
    },
  };
}

function getSession(database: DatabaseSync, id: string): Session {
  const row = statement(
    database,
    `SELECT ${SESSION_COLUMNS}
       FROM sessions WHERE id = ?`,
  ).get(id) as SessionRow | undefined;
  if (!row) throw new ResourceNotFoundError("session", id);
  return toSession(row);
}

function toSession(row: SessionRow): Session {
  return withTimestamps(row);
}
