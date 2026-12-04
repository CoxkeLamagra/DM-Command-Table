import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import {
  isOnlyAbilityScores,
  parseAbilityScores,
} from "../domain/monster-stats.ts";
import { monsterPayload } from "../server/bestiary/monster-definitions.ts";

type Row = { id: string; scope: string | null; payload: string };

// Schema v6: move ability scores out of the stats text and store the derived
// combat numbers. Text that held nothing but the six scores is cleared, which
// matches what a fresh 5etools import now stores, so shared copies still match.
export function backfillMonsterStats(database: DatabaseSync): void {
  const rows = database
    .prepare(
      "SELECT id, scope_campaign_id AS scope, payload FROM monster_definitions ORDER BY rowid",
    )
    .all() as Row[];
  const update = database.prepare(
    "UPDATE monster_definitions SET payload=?, content_hash=? WHERE id=?",
  );
  const repoint = database.prepare(
    "UPDATE monsters SET definition_id=? WHERE definition_id=?",
  );
  const remove = database.prepare("DELETE FROM monster_definitions WHERE id=?");
  const sharedByHash = new Map<string, string>();
  for (const row of rows) {
    const current = JSON.parse(row.payload);
    const stats = typeof current.stats === "string" ? current.stats : "";
    const abilityScores = parseAbilityScores(stats);
    const payload = monsterPayload({
      ...current,
      spellSlots: Array.isArray(current.spellSlots) ? current.spellSlots : [],
      abilityScores,
      stats: abilityScores && isOnlyAbilityScores(stats) ? "" : stats,
    });
    const hash = createHash("sha256").update(payload).digest("hex");
    const keeper = row.scope === null ? sharedByHash.get(hash) : undefined;
    if (keeper) {
      // Two shared copies that only differed in how the old text was written.
      repoint.run(keeper, row.id);
      remove.run(row.id);
      continue;
    }
    if (row.scope === null) sharedByHash.set(hash, row.id);
    update.run(payload, hash, row.id);
  }
}
