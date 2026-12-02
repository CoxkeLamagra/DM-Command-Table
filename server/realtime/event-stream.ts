import type { DatabaseSync } from "node:sqlite";
import type { User } from "../../domain/types.ts";
import { requireCampaignRead } from "../campaigns/access.ts";
import { apiJson } from "../http/http.ts";
import { rejectCrossOrigin } from "../http/origin.ts";
import type {
  CampaignEventHub,
  CampaignSubscriber,
} from "./campaign-events.ts";

const CAMPAIGN_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Browsers wait this long before reconnecting a dropped stream. */
export const RECONNECT_DELAY_MS = 5_000;

/**
 * Events a client may leave unread before its stream is dropped. Events are
 * tiny and a healthy browser reads them at once, so only a stalled connection
 * reaches this.
 */
export const MAX_UNREAD_EVENTS = 64;

const encoder = new TextEncoder();

export function serverSentEvent(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

/**
 * `GET /api/events?campaign=<id>`: a Server-Sent Events stream that pushes the
 * campaign's revision whenever it changes. The caller must already be signed
 * in (`withApiUser`); read access is checked here before the stream opens and
 * re-checked by the hub for as long as it stays open.
 */
export function campaignEventStream(input: {
  request: Request;
  database: DatabaseSync;
  user: User;
  token: string | undefined;
  hub: CampaignEventHub;
}): Response {
  const { request, database, user, token, hub } = input;
  // Only this site's own pages may open a stream. A page on another site, or
  // on a sibling subdomain that still receives the Lax session cookie, could
  // otherwise hold the visitor's connection slots open.
  const site = request.headers.get("sec-fetch-site");
  if (site === "same-site" || site === "cross-site")
    return apiJson({ error: "Invalid request origin." }, 403);
  const originError = rejectCrossOrigin(request);
  if (originError) return originError;
  const campaignId = new URL(request.url).searchParams.get("campaign") ?? "";
  if (!CAMPAIGN_ID.test(campaignId))
    return apiJson({ error: "A campaign id is required." }, 400);
  if (!token) return apiJson({ error: "Authentication required." }, 401);
  requireCampaignRead(database, campaignId, user.userId);

  let controller!: ReadableStreamDefaultController<Uint8Array>;
  let closed = false;
  let unsubscribe = () => {};

  const finish = () => {
    if (closed) return;
    closed = true;
    unsubscribe();
    request.signal.removeEventListener("abort", finish);
    try {
      controller.close();
    } catch {
      /* Already closed by the client. */
    }
  };
  const write = (text: string) => {
    if (closed) throw new Error("Stream closed.");
    // A client that stops reading (a stalled proxy or a half-open
    // connection) would otherwise make the server queue events forever.
    if ((controller.desiredSize ?? 0) < -MAX_UNREAD_EVENTS) {
      finish();
      throw new Error("Stream stalled.");
    }
    controller.enqueue(encoder.encode(text));
  };

  const subscriber: CampaignSubscriber = {
    campaignId,
    userId: user.userId,
    token,
    revision: (revision) => write(serverSentEvent("revision", { revision })),
    ping: () => write(": ping\n\n"),
    revoke: () => {
      if (!closed) write(serverSentEvent("revoked", {}));
      finish();
    },
  };

  const result = hub.subscribe(subscriber);
  if (!result.ok)
    return result.reason === "limit"
      ? apiJson({ error: "Too many open update connections." }, 429)
      : apiJson({ error: "Campaign not found." }, 404);
  unsubscribe = result.unsubscribe;

  const stream = new ReadableStream<Uint8Array>({
    start(value) {
      controller = value;
    },
    cancel: finish,
  });
  write(`retry: ${RECONNECT_DELAY_MS}\n\n`);
  write(serverSentEvent("revision", { revision: result.revision }));
  if (request.signal.aborted) finish();
  else request.signal.addEventListener("abort", finish);

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      // no-transform keeps compression from buffering events.
      "cache-control": "private, no-cache, no-store, no-transform",
      vary: "Cookie",
      // Nginx honours this and passes events through without buffering.
      "x-accel-buffering": "no",
    },
  });
}
