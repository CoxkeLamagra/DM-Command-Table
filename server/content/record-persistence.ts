import type { DatabaseSync } from "node:sqlite";
import { statement } from "../../db/statements.ts";
import { runTransaction } from "../../db/transaction.ts";
import { ResourceNotFoundError } from "../http/conflicts.ts";
import { syncScreenshotReferences } from "../media/screenshots.ts";
import {
  assertUpdated,
  changed,
  index,
  removeIndex,
} from "../support/resource-persistence.ts";

/**
 * The names one kind of campaign content record (Player/NPC, Session, Story
 * beat) is known by in each table it touches. The SQL for reading and writing
 * the record itself stays in its repository; this module owns the steps every
 * write shares: revision check, campaign revision + audit, search index and
 * screenshot references.
 */
export type ContentRecordKind = {
  /** Table holding the record. */
  readonly table: "players" | "sessions" | "story_beats";
  /** Name used in not-found and revision-conflict errors. */
  readonly label: string;
  /** Resource type in the audit log and screenshot references. */
  readonly resourceType: string;
  /** Resource type in the search index. */
  readonly searchType: string;
};

export const PLAYER_RECORD: ContentRecordKind = {
  table: "players",
  label: "player",
  resourceType: "player",
  searchType: "player",
};
export const SESSION_RECORD: ContentRecordKind = {
  table: "sessions",
  label: "session",
  resourceType: "session",
  searchType: "session",
};
export const STORY_RECORD: ContentRecordKind = {
  table: "story_beats",
  label: "story beat",
  resourceType: "story_beat",
  searchType: "story",
};

export type ContentRecordWrite = {
  campaignId: string;
  actorUserId: string;
  id: string;
  /** Search entry title and body. */
  search: { title: string; content: string };
  /** Sanitized rich text whose local images the record references. */
  richText: string;
};

/**
 * Throws the not-found or revision-conflict error for an UPDATE guarded by
 * `WHERE revision = ?` that changed no rows.
 */
export function assertRecordUpdated(
  database: DatabaseSync,
  kind: ContentRecordKind,
  write: Pick<ContentRecordWrite, "campaignId" | "id">,
  expectedRevision: number,
  changes: number | bigint,
): void {
  assertUpdated(
    database,
    kind.table,
    kind.label,
    write.id,
    expectedRevision,
    changes,
    write.campaignId,
  );
}

/** Records a create or update: campaign revision + audit, search entry, screenshot references. */
export function recordSaved(
  database: DatabaseSync,
  kind: ContentRecordKind,
  action: "created" | "updated",
  write: ContentRecordWrite,
): void {
  const { campaignId, actorUserId, id } = write;
  changed(database, campaignId, actorUserId, kind.resourceType, id, action);
  index(
    database,
    campaignId,
    kind.searchType,
    id,
    write.search.title,
    write.search.content,
  );
  syncScreenshotReferences(
    database,
    campaignId,
    actorUserId,
    kind.resourceType,
    id,
    write.richText,
  );
}

/**
 * Deletes one record with its screenshot references and search entry.
 * `beforeDelete` runs inside the transaction, after the record's own
 * screenshot references are released and before the row is removed.
 */
export function deleteContentRecord(
  database: DatabaseSync,
  kind: ContentRecordKind,
  campaignId: string,
  actorUserId: string,
  id: string,
  beforeDelete?: () => void,
): void {
  runTransaction(database, () => {
    syncScreenshotReferences(
      database,
      campaignId,
      actorUserId,
      kind.resourceType,
      id,
      "",
    );
    beforeDelete?.();
    const result = statement(
      database,
      `DELETE FROM ${kind.table} WHERE id = ? AND campaign_id = ?`,
    ).run(id, campaignId);
    if (!result.changes) throw new ResourceNotFoundError(kind.label, id);
    removeIndex(database, campaignId, kind.searchType, id);
    changed(
      database,
      campaignId,
      actorUserId,
      kind.resourceType,
      id,
      "deleted",
    );
  });
}
