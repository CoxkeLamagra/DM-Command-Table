import type { DatabaseSync } from "node:sqlite";
import { onCommit } from "../../db/commit-hooks.ts";
import { statement } from "../../db/statements.ts";
import { campaignRole } from "../campaigns/access.ts";
import { userForSessionToken } from "../identity/auth.ts";

/**
 * One open push connection: a signed-in browser tab watching one campaign.
 * The hub keeps the raw session token only in memory so it can notice
 * sign-outs, expiry and removed campaign access while the stream is open.
 */
export type CampaignSubscriber = {
  campaignId: string;
  userId: string;
  token: string;
  /** Sends the campaign's current revision. */
  revision(revision: number): void;
  /** Sends a keep-alive comment so proxies keep the connection open. */
  ping(): void;
  /** Ends the stream because the account may no longer read the campaign. */
  revoke(): void;
};

export type CampaignEventHubOptions = {
  database: () => DatabaseSync;
  /** Server-side safety check for writes that bypass `runTransaction`. */
  checkIntervalMs?: number;
  /** Keep-alive and access re-check interval; below Nginx's 60 s timeout. */
  heartbeatIntervalMs?: number;
  maxPerUser?: number;
  maxTotal?: number;
};

export type SubscribeResult =
  | { ok: true; revision: number; unsubscribe: () => void }
  | { ok: false; reason: "limit" | "missing" };

export const PUSH_LIMITS = {
  checkIntervalMs: 10_000,
  heartbeatIntervalMs: 20_000,
  maxPerUser: 12,
  maxTotal: 1_000,
} as const;

export function createCampaignEventHub(options: CampaignEventHubOptions) {
  const checkIntervalMs =
    options.checkIntervalMs ?? PUSH_LIMITS.checkIntervalMs;
  const heartbeatIntervalMs =
    options.heartbeatIntervalMs ?? PUSH_LIMITS.heartbeatIntervalMs;
  const maxPerUser = options.maxPerUser ?? PUSH_LIMITS.maxPerUser;
  const maxTotal = options.maxTotal ?? PUSH_LIMITS.maxTotal;

  const byCampaign = new Map<string, Set<CampaignSubscriber>>();
  const revisions = new Map<string, number>();
  const perUser = new Map<string, number>();
  let total = 0;
  let scheduled = false;
  let stopCommits: (() => void) | undefined;
  let checkTimer: ReturnType<typeof setInterval> | undefined;
  let heartbeatTimer: ReturnType<typeof setInterval> | undefined;

  function currentRevision(campaignId: string): number | null {
    const row = statement(
      options.database(),
      "SELECT revision FROM campaigns WHERE id = ?",
    ).get(campaignId) as { revision: number } | undefined;
    return row?.revision ?? null;
  }

  function stillAllowed(subscriber: CampaignSubscriber): boolean {
    const database = options.database();
    const user = userForSessionToken(database, subscriber.token);
    return (
      user?.userId === subscriber.userId &&
      campaignRole(database, subscriber.campaignId, user.userId) !== null
    );
  }

  function remove(subscriber: CampaignSubscriber): void {
    const set = byCampaign.get(subscriber.campaignId);
    if (!set?.delete(subscriber)) return;
    total--;
    const mine = (perUser.get(subscriber.userId) ?? 1) - 1;
    if (mine) perUser.set(subscriber.userId, mine);
    else perUser.delete(subscriber.userId);
    if (!set.size) {
      byCampaign.delete(subscriber.campaignId);
      revisions.delete(subscriber.campaignId);
    }
    if (!total) stop();
  }

  function revoke(subscriber: CampaignSubscriber): void {
    remove(subscriber);
    try {
      subscriber.revoke();
    } catch {
      /* The connection is already gone. */
    }
  }

  function send(subscriber: CampaignSubscriber, revision: number): void {
    try {
      subscriber.revision(revision);
    } catch {
      remove(subscriber);
    }
  }

  /** Pushes the new revision of every watched campaign that changed. */
  function check(): void {
    scheduled = false;
    for (const [campaignId, subscribers] of [...byCampaign]) {
      // Runs from timers: a database error must never escape and end the
      // process. The revision is only recorded once every watcher has been
      // handled, so the next check retries anything skipped here.
      let revision: number | null;
      let allowed: Map<CampaignSubscriber, boolean>;
      try {
        revision = currentRevision(campaignId);
        if (revision !== null && revision === revisions.get(campaignId))
          continue;
        // A change can be a removed membership, so access is re-checked
        // before anything about the campaign is sent.
        allowed = new Map(
          [...subscribers].map((subscriber) => [
            subscriber,
            revision !== null && stillAllowed(subscriber),
          ]),
        );
      } catch {
        return; // Database busy or closing; the next check retries.
      }
      for (const [subscriber, ok] of allowed) {
        if (!ok) revoke(subscriber);
        else if (revision !== null) send(subscriber, revision);
      }
      if (revision !== null && byCampaign.has(campaignId))
        revisions.set(campaignId, revision);
    }
  }

  function heartbeat(): void {
    for (const subscribers of [...byCampaign.values()])
      for (const subscriber of [...subscribers]) {
        let allowed: boolean;
        try {
          allowed = stillAllowed(subscriber);
        } catch {
          allowed = true; // Transient database error; retry next beat.
        }
        if (!allowed) {
          revoke(subscriber);
          continue;
        }
        try {
          subscriber.ping();
        } catch {
          remove(subscriber);
        }
      }
  }

  function schedule(): void {
    if (scheduled || !total) return;
    scheduled = true;
    // Coalesce bursts of commits into one check after the current request
    // has finished its synchronous work.
    setImmediate(check);
  }

  function start(): void {
    stopCommits ??= onCommit(schedule);
    checkTimer ??= setInterval(check, checkIntervalMs);
    heartbeatTimer ??= setInterval(heartbeat, heartbeatIntervalMs);
    checkTimer.unref?.();
    heartbeatTimer.unref?.();
  }

  function stop(): void {
    stopCommits?.();
    stopCommits = undefined;
    clearInterval(checkTimer);
    clearInterval(heartbeatTimer);
    checkTimer = heartbeatTimer = undefined;
  }

  function subscribe(subscriber: CampaignSubscriber): SubscribeResult {
    if (total >= maxTotal) return { ok: false, reason: "limit" };
    const mine = perUser.get(subscriber.userId) ?? 0;
    if (mine >= maxPerUser) return { ok: false, reason: "limit" };
    const revision = currentRevision(subscriber.campaignId);
    if (revision === null) return { ok: false, reason: "missing" };
    let set = byCampaign.get(subscriber.campaignId);
    if (!set) {
      set = new Set();
      byCampaign.set(subscriber.campaignId, set);
      revisions.set(subscriber.campaignId, revision);
    }
    set.add(subscriber);
    total++;
    perUser.set(subscriber.userId, mine + 1);
    start();
    return { ok: true, revision, unsubscribe: () => remove(subscriber) };
  }

  return {
    subscribe,
    check,
    heartbeat,
    size: () => total,
    close(): void {
      for (const set of [...byCampaign.values()])
        for (const subscriber of [...set]) remove(subscriber);
      stop();
    },
  };
}

export type CampaignEventHub = ReturnType<typeof createCampaignEventHub>;

const HUB = Symbol.for("dm-command-table.campaign-event-hub");

/** The process-wide hub, shared by every bundled copy of this module. */
export function campaignEventHub(database: () => DatabaseSync) {
  const holder = globalThis as typeof globalThis & {
    [HUB]?: CampaignEventHub;
  };
  return (holder[HUB] ??= createCampaignEventHub({ database }));
}
