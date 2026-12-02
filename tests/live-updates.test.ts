import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { runMigrations } from "../db/migrations.ts";
import { runTransaction } from "../db/transaction.ts";
import { createCampaignRepository } from "../server/campaigns/campaign-repository.ts";
import { createMembershipRepository } from "../server/campaigns/membership-repository.ts";
import { AuthorizationError } from "../server/campaigns/access.ts";
import {
  createCampaignEventHub,
  type CampaignSubscriber,
} from "../server/realtime/campaign-events.ts";
import {
  campaignEventStream,
  MAX_UNREAD_EVENTS,
} from "../server/realtime/event-stream.ts";
import {
  createLiveUpdates,
  liveUpdatesUrl,
  reconnectDelay,
  type EventSourceLike,
} from "../features/workspace/live-updates.ts";

const TOKENS = {
  owner: "o".repeat(43),
  viewer: "v".repeat(43),
  outsider: "x".repeat(43),
};

function fixture() {
  const database = new DatabaseSync(":memory:");
  database.exec("PRAGMA foreign_keys = ON");
  runMigrations(database);
  const now = Date.now();
  const insert = database.prepare(
    `INSERT INTO users
      (id, display_name, username, password_hash, is_admin, created_at, updated_at)
     VALUES (?, ?, ?, 'hash', 0, ?, ?)`,
  );
  const session = database.prepare(
    "INSERT INTO local_sessions(token_hash,user_id,expires_at,created_at) VALUES(?,?,?,?)",
  );
  for (const [name, token] of Object.entries(TOKENS)) {
    insert.run(name, name, name, now, now);
    session.run(
      createHash("sha256").update(token).digest("hex"),
      name,
      now + 3_600_000,
      now,
    );
  }
  const campaigns = createCampaignRepository(database);
  const campaign = campaigns.create("owner", { name: "Live campaign" });
  createMembershipRepository(database).grant(
    campaign.id,
    "owner",
    "viewer",
    "viewer",
  );
  const hub = createCampaignEventHub({
    database: () => database,
    checkIntervalMs: 60_000,
    heartbeatIntervalMs: 60_000,
    maxPerUser: 2,
    maxTotal: 3,
  });
  return { database, campaign, campaigns, hub };
}

function recorder(
  campaignId: string,
  userId: keyof typeof TOKENS,
): CampaignSubscriber & { events: string[] } {
  const events: string[] = [];
  return {
    campaignId,
    userId,
    token: TOKENS[userId],
    events,
    revision: (revision) => events.push(`revision:${revision}`),
    ping: () => events.push("ping"),
    revoke: () => events.push("revoked"),
  };
}

const afterCommit = () => new Promise((resolve) => setImmediate(resolve));

test("a committed campaign change is pushed to every watching member", async () => {
  const { database, campaign, campaigns, hub } = fixture();
  const owner = recorder(campaign.id, "owner");
  const viewer = recorder(campaign.id, "viewer");
  const subscribed = hub.subscribe(owner);
  assert.ok(subscribed.ok);
  assert.equal(subscribed.revision, campaign.revision);
  assert.ok(hub.subscribe(viewer).ok);

  const updated = campaigns.update(campaign.id, "owner", campaign.revision, {
    name: "Renamed",
  });
  assert.deepEqual(owner.events, [], "pushes wait until the write is done");
  await afterCommit();
  assert.deepEqual(owner.events, [`revision:${updated.revision}`]);
  assert.deepEqual(viewer.events, [`revision:${updated.revision}`]);

  // A commit that does not change the revision pushes nothing.
  runTransaction(database, () => database.exec("SELECT 1"));
  await afterCommit();
  assert.equal(owner.events.length, 1);

  hub.close();
  database.close();
});

test("a rolled-back write pushes nothing", async () => {
  const { database, campaign, hub } = fixture();
  const owner = recorder(campaign.id, "owner");
  hub.subscribe(owner);
  assert.throws(() =>
    runTransaction(database, () => {
      database
        .prepare("UPDATE campaigns SET revision = revision + 1 WHERE id = ?")
        .run(campaign.id);
      throw new Error("rolled back");
    }),
  );
  await afterCommit();
  hub.check();
  assert.deepEqual(owner.events, []);
  hub.close();
  database.close();
});

test("the safety check catches writes made outside a transaction", () => {
  const { database, campaign, hub } = fixture();
  const owner = recorder(campaign.id, "owner");
  hub.subscribe(owner);
  database
    .prepare("UPDATE campaigns SET revision = revision + 5 WHERE id = ?")
    .run(campaign.id);
  hub.check();
  assert.deepEqual(owner.events, [`revision:${campaign.revision + 5}`]);
  hub.close();
  database.close();
});

test("removed access, sign-out and deleted campaigns end the stream", async () => {
  const { database, campaign, campaigns, hub } = fixture();
  const owner = recorder(campaign.id, "owner");
  const viewer = recorder(campaign.id, "viewer");
  hub.subscribe(owner);
  hub.subscribe(viewer);

  createMembershipRepository(database).revoke(campaign.id, "owner", "viewer");
  const updated = campaigns.update(campaign.id, "owner", campaign.revision, {
    name: "Secret plans",
  });
  await afterCommit();
  assert.deepEqual(viewer.events, ["revoked"], "no revision after revocation");
  assert.deepEqual(owner.events, [`revision:${updated.revision}`]);
  assert.equal(hub.size(), 1);

  hub.heartbeat();
  assert.deepEqual(owner.events.at(-1), "ping");
  database.prepare("DELETE FROM local_sessions WHERE user_id = 'owner'").run();
  hub.heartbeat();
  assert.equal(owner.events.at(-1), "revoked");
  assert.equal(hub.size(), 0);

  hub.close();
  database.close();
});

test("heartbeat notices a membership removed without a revision change", () => {
  const { database, campaign, hub } = fixture();
  const viewer = recorder(campaign.id, "viewer");
  hub.subscribe(viewer);
  hub.heartbeat();
  assert.deepEqual(viewer.events, ["ping"]);
  createMembershipRepository(database).revoke(campaign.id, "owner", "viewer");
  hub.heartbeat();
  assert.deepEqual(viewer.events, ["ping", "revoked"]);
  hub.close();
  database.close();
});

test("connection limits apply per account and in total", () => {
  const { database, campaign, hub } = fixture();
  const first = hub.subscribe(recorder(campaign.id, "owner"));
  assert.ok(first.ok);
  assert.ok(hub.subscribe(recorder(campaign.id, "owner")).ok);
  assert.deepEqual(hub.subscribe(recorder(campaign.id, "owner")), {
    ok: false,
    reason: "limit",
  });
  assert.ok(hub.subscribe(recorder(campaign.id, "viewer")).ok);
  assert.deepEqual(hub.subscribe(recorder(campaign.id, "viewer")), {
    ok: false,
    reason: "limit",
  });
  if (first.ok) first.unsubscribe();
  assert.ok(hub.subscribe(recorder(campaign.id, "viewer")).ok);
  hub.close();
  assert.equal(hub.size(), 0);
  database.close();
});

async function readEvents(response: Response, count: number) {
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let text = "";
  while (text.split("\n\n").length - 1 < count) {
    const { value, done } = await reader.read();
    if (done) break;
    text += decoder.decode(value);
  }
  return { text, reader };
}

test("the event stream checks access and sends the current revision", async () => {
  const { database, campaign, campaigns, hub } = fixture();
  const url = (id: string) =>
    `http://localhost/api/events?campaign=${encodeURIComponent(id)}`;
  const user = (userId: string) => ({
    userId,
    username: userId,
    displayName: userId,
    isAdmin: false,
  });

  const bad = campaignEventStream({
    request: new Request(url("not-a-campaign")),
    database,
    user: user("owner"),
    token: TOKENS.owner,
    hub,
  });
  assert.equal(bad.status, 400);
  assert.throws(
    () =>
      campaignEventStream({
        request: new Request(url(campaign.id)),
        database,
        user: user("outsider"),
        token: TOKENS.outsider,
        hub,
      }),
    AuthorizationError,
  );
  assert.equal(hub.size(), 0);

  const abort = new AbortController();
  const response = campaignEventStream({
    request: new Request(url(campaign.id), { signal: abort.signal }),
    database,
    user: user("viewer"),
    token: TOKENS.viewer,
    hub,
  });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type")!, /^text\/event-stream/);
  assert.equal(response.headers.get("x-accel-buffering"), "no");
  assert.match(response.headers.get("cache-control")!, /no-transform/);
  const { text, reader } = await readEvents(response, 2);
  assert.equal(
    text,
    `retry: 5000\n\nevent: revision\ndata: {"revision":${campaign.revision}}\n\n`,
  );

  const updated = campaigns.update(campaign.id, "owner", campaign.revision, {
    name: "Pushed",
  });
  await afterCommit();
  const next = await reader.read();
  assert.equal(
    new TextDecoder().decode(next.value),
    `event: revision\ndata: {"revision":${updated.revision}}\n\n`,
  );

  abort.abort();
  assert.equal(hub.size(), 0, "closing the request unsubscribes");
  assert.equal((await reader.read()).done, true);
  hub.close();
  database.close();
});

class FakeSource implements EventSourceLike {
  onopen: ((event: Event) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  closed = false;
  listeners = new Map<string, (event: MessageEvent) => void>();
  readonly url: string;
  constructor(url: string) {
    this.url = url;
  }
  addEventListener(type: string, listener: (event: MessageEvent) => void) {
    this.listeners.set(type, listener);
  }
  close() {
    this.closed = true;
  }
  emit(type: string, data: string) {
    this.listeners.get(type)?.({ data } as MessageEvent);
  }
}

test("the browser client reconnects with backoff and reports stream state", () => {
  const sources: FakeSource[] = [];
  const timers: Array<{ callback: () => void; delay: number }> = [];
  const log: string[] = [];
  const live = createLiveUpdates({
    campaignId: "c 1",
    createSource: (url) => {
      const source = new FakeSource(url);
      sources.push(source);
      return source;
    },
    setTimer: (callback, delay) => timers.push({ callback, delay }),
    clearTimer: () => {},
    random: () => 0,
    onRevision: (revision) => log.push(`revision:${revision}`),
    onStreaming: (value) => log.push(`streaming:${value}`),
    onRevoked: () => log.push("revoked"),
  });

  live.start();
  assert.equal(sources[0].url, liveUpdatesUrl("c 1"));
  assert.equal(sources[0].url, "/api/events?campaign=c%201");
  sources[0].onopen!(new Event("open"));
  sources[0].emit("revision", '{"revision":7}');
  sources[0].emit("revision", "not json");
  sources[0].emit("revision", '{"revision":"8"}');
  assert.deepEqual(log, ["streaming:true", "revision:7"]);
  assert.equal(live.streaming, true);

  // A drop falls back to polling and reconnects after a growing delay.
  sources[0].onerror!(new Event("error"));
  assert.equal(sources[0].closed, true);
  assert.equal(live.streaming, false);
  assert.equal(timers[0].delay, 2_000);
  timers[0].callback();
  sources[1].onerror!(new Event("error"));
  assert.equal(timers[1].delay, 4_000);
  timers[1].callback();
  sources[2].onopen!(new Event("open"));
  sources[2].emit("revoked", "{}");
  assert.equal(timers[2].delay, 2_000, "a successful open resets backoff");
  assert.deepEqual(log, [
    "streaming:true",
    "revision:7",
    "streaming:false",
    "streaming:true",
    "revoked",
    "streaming:false",
  ]);

  // Events from a replaced connection are ignored.
  sources[0].emit("revision", '{"revision":99}');
  assert.ok(!log.includes("revision:99"));

  live.stop();
  timers[2].callback();
  assert.equal(sources.length, 3, "a stopped client does not reconnect");
});

test("reconnect delays are capped", () => {
  assert.equal(
    reconnectDelay(1, 2_000, 60_000, () => 0),
    2_000,
  );
  assert.equal(
    reconnectDelay(5, 2_000, 60_000, () => 0),
    32_000,
  );
  assert.equal(
    reconnectDelay(20, 2_000, 60_000, () => 0),
    60_000,
  );
  assert.equal(
    reconnectDelay(20, 2_000, 60_000, () => 1),
    72_000,
  );
});

test("a database error during a push check is retried instead of thrown", async () => {
  const { database, campaign, hub } = fixture();
  const owner = recorder(campaign.id, "owner");
  assert.ok(hub.subscribe(owner).ok);
  database
    .prepare("UPDATE campaigns SET revision = revision + 1 WHERE id = ?")
    .run(campaign.id);
  database.exec("ALTER TABLE local_sessions RENAME TO local_sessions_away");
  assert.doesNotThrow(() => hub.check(), "timers must never throw");
  assert.deepEqual(owner.events, []);
  database.exec("ALTER TABLE local_sessions_away RENAME TO local_sessions");
  hub.check();
  assert.deepEqual(owner.events, [`revision:${campaign.revision + 1}`]);
  hub.close();
  database.close();
});

test("streams are refused to other sites and dropped when they stall", async () => {
  const { database, campaign, hub } = fixture();
  const open = (headers: Record<string, string> = {}) =>
    campaignEventStream({
      request: new Request(
        `http://localhost/api/events?campaign=${campaign.id}`,
        { headers },
      ),
      database,
      user: {
        userId: "viewer",
        username: "viewer",
        displayName: "viewer",
        isAdmin: false,
      },
      token: TOKENS.viewer,
      hub,
    });
  assert.equal(open({ "sec-fetch-site": "cross-site" }).status, 403);
  assert.equal(open({ "sec-fetch-site": "same-site" }).status, 403);
  assert.equal(open({ origin: "https://evil.example" }).status, 403);
  assert.equal(hub.size(), 0);

  const response = open({ "sec-fetch-site": "same-origin" });
  assert.equal(response.status, 200);
  assert.equal(hub.size(), 1);
  // Nobody reads the body: after enough unread keep-alives the stream ends.
  for (let beat = 0; beat < MAX_UNREAD_EVENTS + 2; beat++) hub.heartbeat();
  assert.equal(hub.size(), 0, "a stalled stream releases its slot");
  hub.close();
  database.close();
});
