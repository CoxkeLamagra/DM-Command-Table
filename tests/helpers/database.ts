import { DatabaseSync } from "node:sqlite";
import { runMigrations } from "../../db/migrations.ts";

/**
 * A database with every migration applied and foreign keys on, as the
 * application opens it. In memory unless a filename is given.
 */
export function createTestDatabase(filename = ":memory:"): DatabaseSync {
  const database = new DatabaseSync(filename);
  database.exec("PRAGMA foreign_keys = ON");
  runMigrations(database);
  return database;
}

export type TestUser = {
  id: string;
  /** Defaults to the id. */
  username?: string;
  /** Defaults to the id with a capital first letter ("owner" → "Owner"). */
  displayName?: string;
  passwordHash?: string;
  isAdmin?: boolean;
  /** Used for created_at and updated_at. Defaults to now. */
  createdAt?: number;
};

/**
 * Inserts an account by column name, so tests keep working when the users
 * table gains a column. A string is shorthand for `{ id }`. Returns the id.
 */
export function insertUser(
  database: DatabaseSync,
  user: string | TestUser,
): string {
  const {
    id,
    username = id,
    displayName = id.charAt(0).toUpperCase() + id.slice(1),
    passwordHash = "hash",
    isAdmin = false,
    createdAt = Date.now(),
  } = typeof user === "string" ? { id: user } : user;
  database
    .prepare(
      `INSERT INTO users
        (id, display_name, username, password_hash, is_admin, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      displayName,
      username,
      passwordHash,
      isAdmin ? 1 : 0,
      createdAt,
      createdAt,
    );
  return id;
}

/** Inserts several accounts; see `insertUser`. */
export function insertUsers(
  database: DatabaseSync,
  users: Array<string | TestUser>,
): string[] {
  return users.map((user) => insertUser(database, user));
}

/** Gives an account a role in a campaign it does not own. */
export function addCampaignMember(
  database: DatabaseSync,
  campaignId: string,
  userId: string,
  role: "viewer" | "editor",
  at = Date.now(),
): void {
  database
    .prepare(
      `INSERT INTO campaign_members
        (campaign_id, user_id, role, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(campaignId, userId, role, at, at);
}
