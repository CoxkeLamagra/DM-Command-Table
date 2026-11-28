import { statement } from "../../db/statements.ts";
import { sanitizeRichText } from "../security/sanitize-rich-text.ts";
import type { DatabaseSync } from "node:sqlite";
import { runTransaction } from "../../db/transaction.ts";
import {
  requireCampaignEdit,
  requireCampaignRead,
} from "../campaigns/access.ts";
import { ResourceNotFoundError } from "../http/conflicts.ts";
import type { Player } from "../../domain/types.ts";
import { withTimestamps } from "../support/resource-persistence.ts";
import {
  PLAYER_RECORD,
  assertRecordUpdated,
  deleteContentRecord,
  recordSaved,
  type ContentRecordWrite,
} from "./record-persistence.ts";

type PlayerRow = Omit<Player, "createdAt" | "updatedAt"> & {
  createdAt: number;
  updatedAt: number;
};
type PlayerInput = Omit<
  Player,
  "id" | "campaignId" | "revision" | "createdAt" | "updatedAt" | "kind"
> & { kind?: Player["kind"] };

const PLAYER_COLUMNS = `id, campaign_id AS campaignId, name, kind, race, class_name AS className,
            level, hit_points AS hitPoints, armor_class AS armorClass, notes,
            revision, created_at AS createdAt, updated_at AS updatedAt`;

export function createPlayerRepository(database: DatabaseSync) {
  // The search entry keeps indexing the submitted notes, as before.
  const write = (
    campaignId: string,
    actorUserId: string,
    id: string,
    input: PlayerInput,
    richText: string,
  ): ContentRecordWrite => ({
    campaignId,
    actorUserId,
    id,
    search: {
      title: input.name,
      content: `${input.race} ${input.className} ${input.notes}`,
    },
    richText,
  });
  return {
    listPlayers(campaignId: string, actorUserId: string): Player[] {
      requireCampaignRead(database, campaignId, actorUserId);
      return (
        statement(
          database,
          `SELECT ${PLAYER_COLUMNS}
           FROM players WHERE campaign_id = ? ORDER BY name COLLATE NOCASE, id`,
        ).all(campaignId) as PlayerRow[]
      ).map(toPlayer);
    },
    createPlayer(
      campaignId: string,
      actorUserId: string,
      input: PlayerInput,
    ): Player {
      requireCampaignEdit(database, campaignId, actorUserId);
      const safeText = sanitizeRichText(input.notes ?? "");
      const id = crypto.randomUUID();
      const now = Date.now();
      runTransaction(database, () => {
        statement(
          database,
          `INSERT INTO players
          (id, campaign_id, kind, name, race, class_name, level, hit_points,
           armor_class, notes, revision, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        ).run(
          id,
          campaignId,
          input.kind ?? "player",
          input.name,
          input.race,
          input.className,
          input.level,
          input.hitPoints,
          input.armorClass,
          safeText,
          now,
          now,
        );
        recordSaved(
          database,
          PLAYER_RECORD,
          "created",
          write(campaignId, actorUserId, id, input, safeText),
        );
      });
      return getPlayer(database, id);
    },
    updatePlayer(
      campaignId: string,
      actorUserId: string,
      id: string,
      expectedRevision: number,
      input: PlayerInput,
    ): Player {
      requireCampaignEdit(database, campaignId, actorUserId);
      const safeText = sanitizeRichText(input.notes ?? "");
      const change = write(campaignId, actorUserId, id, input, safeText);
      runTransaction(database, () => {
        const result = statement(
          database,
          `UPDATE players SET kind = ?, name = ?, race = ?, class_name = ?, level = ?,
           hit_points = ?, armor_class = ?, notes = ?, revision = revision + 1,
           updated_at = ?
         WHERE id = ? AND campaign_id = ? AND revision = ?`,
        ).run(
          input.kind ?? "player",
          input.name,
          input.race,
          input.className,
          input.level,
          input.hitPoints,
          input.armorClass,
          safeText,
          Date.now(),
          id,
          campaignId,
          expectedRevision,
        );
        assertRecordUpdated(
          database,
          PLAYER_RECORD,
          change,
          expectedRevision,
          result.changes,
        );
        recordSaved(database, PLAYER_RECORD, "updated", change);
      });
      return getPlayer(database, id);
    },
    deletePlayer(campaignId: string, actorUserId: string, id: string): void {
      requireCampaignEdit(database, campaignId, actorUserId);
      deleteContentRecord(database, PLAYER_RECORD, campaignId, actorUserId, id);
    },
  };
}

function getPlayer(database: DatabaseSync, id: string): Player {
  const row = statement(
    database,
    `SELECT ${PLAYER_COLUMNS}
       FROM players WHERE id = ?`,
  ).get(id) as PlayerRow | undefined;
  if (!row) throw new ResourceNotFoundError("player", id);
  return toPlayer(row);
}

function toPlayer(row: PlayerRow): Player {
  return withTimestamps(row);
}
