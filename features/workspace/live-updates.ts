/**
 * Browser side of `GET /api/events`: keeps one Server-Sent Events connection
 * per visible campaign tab and reconnects with backoff when it drops. While
 * the stream is down the caller falls back to polling, so a dead proxy or a
 * restarted server only makes updates slower, never missing.
 */

export type EventSourceLike = {
  onopen: ((event: Event) => void) | null;
  onerror: ((event: Event) => void) | null;
  addEventListener(type: string, listener: (event: MessageEvent) => void): void;
  close(): void;
};

export type LiveUpdateOptions = {
  campaignId: string;
  /** A newer (or equal) campaign revision reported by the server. */
  onRevision(revision: number): void;
  /** The stream opened (true) or dropped and polling should take over (false). */
  onStreaming(streaming: boolean): void;
  /** The server ended the stream because access was lost. */
  onRevoked(): void;
  createSource?: (url: string) => EventSourceLike;
  setTimer?: (callback: () => void, delayMs: number) => unknown;
  clearTimer?: (timer: unknown) => void;
  random?: () => number;
  minDelayMs?: number;
  maxDelayMs?: number;
};

export const LIVE_UPDATE_DELAYS = { minDelayMs: 2_000, maxDelayMs: 60_000 };

export function liveUpdatesUrl(campaignId: string): string {
  return `/api/events?campaign=${encodeURIComponent(campaignId)}`;
}

export function reconnectDelay(
  failures: number,
  minDelayMs = LIVE_UPDATE_DELAYS.minDelayMs,
  maxDelayMs = LIVE_UPDATE_DELAYS.maxDelayMs,
  random = Math.random,
): number {
  const base = Math.min(
    maxDelayMs,
    minDelayMs * 2 ** Math.max(0, failures - 1),
  );
  // Up to 20 % jitter so many tabs do not reconnect in lockstep after a restart.
  return Math.round(base * (1 + random() * 0.2));
}

export function supportsLiveUpdates(): boolean {
  return typeof window !== "undefined" && typeof EventSource === "function";
}

export function createLiveUpdates(options: LiveUpdateOptions) {
  const createSource =
    options.createSource ?? ((url: string) => new EventSource(url));
  const setTimer =
    options.setTimer ??
    ((callback: () => void, delay: number) => setTimeout(callback, delay));
  const clearTimer =
    options.clearTimer ??
    ((timer: unknown) => clearTimeout(timer as ReturnType<typeof setTimeout>));
  let source: EventSourceLike | undefined;
  let timer: unknown;
  let failures = 0;
  let streaming = false;
  let running = false;

  function setStreaming(value: boolean) {
    if (streaming === value) return;
    streaming = value;
    options.onStreaming(value);
  }

  function disconnect() {
    source?.close();
    source = undefined;
    if (timer !== undefined) clearTimer(timer);
    timer = undefined;
  }

  function retryLater() {
    disconnect();
    setStreaming(false);
    if (!running) return;
    failures++;
    timer = setTimer(
      () => {
        timer = undefined;
        connect();
      },
      reconnectDelay(
        failures,
        options.minDelayMs,
        options.maxDelayMs,
        options.random,
      ),
    );
  }

  function connect() {
    if (!running || source) return;
    const current = createSource(liveUpdatesUrl(options.campaignId));
    source = current;
    current.onopen = () => {
      if (source !== current) return;
      failures = 0;
      setStreaming(true);
    };
    // A browser retries some failures itself but gives up on an HTTP error
    // (401, 403, 429 …), so reconnection is always handled here instead.
    current.onerror = () => {
      if (source === current) retryLater();
    };
    current.addEventListener("revision", (event) => {
      if (source !== current) return;
      try {
        const { revision } = JSON.parse(event.data) as { revision?: unknown };
        if (typeof revision === "number" && Number.isFinite(revision))
          options.onRevision(revision);
      } catch {
        /* Ignore a malformed event; the next one or polling catches up. */
      }
    });
    current.addEventListener("revoked", () => {
      if (source !== current) return;
      options.onRevoked();
      retryLater();
    });
  }

  return {
    start() {
      if (running) return;
      running = true;
      connect();
    },
    stop() {
      running = false;
      failures = 0;
      disconnect();
      setStreaming(false);
    },
    get streaming() {
      return streaming;
    },
  };
}
