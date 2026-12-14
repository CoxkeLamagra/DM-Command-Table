import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import {
  RECENT_ERROR_LIMIT,
  clearRecentErrors,
  logger,
  recentErrors,
  setLogWriter,
  setRequestUser,
  withRequestLog,
  type LogLevel,
} from "../server/support/logger.ts";
import { apiError } from "../server/http/http.ts";
import { PublicApiError } from "../server/http/errors.ts";

let lines: { level: LogLevel; entry: Record<string, unknown> }[] = [];
let previousLevel: string | undefined;

beforeEach(() => {
  lines = [];
  previousLevel = process.env.LOG_LEVEL;
  process.env.LOG_LEVEL = "debug";
  setLogWriter((level, line) =>
    lines.push({ level, entry: JSON.parse(line) as Record<string, unknown> }),
  );
  clearRecentErrors();
});

afterEach(() => {
  setLogWriter(null);
  clearRecentErrors();
  if (previousLevel === undefined) delete process.env.LOG_LEVEL;
  else process.env.LOG_LEVEL = previousLevel;
});

test("log lines are single JSON objects with redacted secrets", () => {
  logger.info("hello", { password: "hunter2", sessionToken: "x", count: 2 });
  assert.equal(lines.length, 1);
  const [{ level, entry }] = lines;
  assert.equal(level, "info");
  assert.equal(entry.msg, "hello");
  assert.equal(entry.level, "info");
  assert.equal(entry.password, "[redacted]");
  assert.equal(entry.sessionToken, "[redacted]");
  assert.equal(entry.count, 2);
  assert.match(String(entry.time), /^\d{4}-\d\d-\d\dT/);
});

test("secrets are redacted inside nested fields too", () => {
  const when = new Date(0);
  logger.warn("nested", {
    details: {
      user: "ann",
      auth: { bootstrapToken: "t", list: [{ password: "p" }] },
    },
    when,
    recent: true,
  });
  const [{ entry }] = lines;
  assert.deepEqual(entry.details, {
    user: "ann",
    auth: { bootstrapToken: "[redacted]", list: [{ password: "[redacted]" }] },
  });
  assert.equal(entry.when, when.toISOString());
  assert.deepEqual(recentErrors()[0]?.details, {
    details: {
      user: "ann",
      auth: {
        bootstrapToken: "[redacted]",
        list: [{ password: "[redacted]" }],
      },
    },
    when,
  });
});

test("LOG_LEVEL hides lower levels but errors are still remembered", () => {
  process.env.LOG_LEVEL = "error";
  logger.info("quiet");
  logger.warn("also quiet");
  logger.error("loud", { error: new Error("boom") });
  assert.deepEqual(
    lines.map(({ entry }) => entry.msg),
    ["loud"],
  );
  const [recent] = recentErrors();
  assert.equal(recent.message, "loud");
  assert.equal(recent.error?.message, "boom");
  assert.match(recent.error?.stack ?? "", /boom/);
});

test("warnings reach Recent errors only when asked", () => {
  logger.warn("routine");
  logger.warn("notable", { recent: true, detail: "disk" });
  const errors = recentErrors();
  assert.equal(errors.length, 1);
  assert.equal(errors[0].level, "warn");
  assert.deepEqual(errors[0].details, { detail: "disk" });
});

test("the recent error buffer is bounded and newest first", () => {
  process.env.LOG_LEVEL = "error";
  setLogWriter(() => {});
  for (let index = 0; index < RECENT_ERROR_LIMIT + 25; index += 1)
    logger.error(`error ${index}`);
  const errors = recentErrors();
  assert.equal(errors.length, RECENT_ERROR_LIMIT);
  assert.equal(errors[0].message, `error ${RECENT_ERROR_LIMIT + 24}`);
});

test("requests are logged with id, path, user, status and duration", async () => {
  const response = await withRequestLog(
    new Request("http://local.test/api/campaigns/abc?token=secret", {
      method: "post",
    }),
    () => {
      setRequestUser("user-1");
      logger.debug("inside");
      return Response.json({ ok: true }, { status: 201 });
    },
  );
  assert.equal(response.status, 201);
  const requestId = response.headers.get("x-request-id");
  assert.ok(requestId);
  const [inside, finished] = lines.map(({ entry }) => entry);
  assert.equal(inside.requestId, requestId);
  assert.equal(finished.msg, "request");
  assert.equal(finished.method, "POST");
  assert.equal(finished.path, "/api/campaigns/abc");
  assert.equal(finished.userId, "user-1");
  assert.equal(finished.status, 201);
  assert.equal(typeof finished.durationMs, "number");
});

test("unexpected API errors are logged with the request id and returned to the client", async () => {
  const response = await withRequestLog(
    new Request("http://local.test/api/combat"),
    () => apiError(new TypeError("cannot read x")),
  );
  assert.equal(response.status, 500);
  const body = (await response.json()) as { error: string; requestId: string };
  assert.equal(body.requestId, response.headers.get("x-request-id"));
  assert.equal(body.error, "The request could not be completed.");
  const [recent] = recentErrors();
  assert.equal(recent.message, "Unexpected API error");
  assert.equal(recent.path, "/api/combat");
  assert.equal(recent.status, 500);
  assert.equal(recent.requestId, body.requestId);
  assert.equal(lines.at(-1)?.level, "warn");
});

test("thrown handler errors still produce a logged 500 response", async () => {
  const response = await withRequestLog(
    new Request("http://local.test/api/x"),
    () => {
      throw new Error("handler exploded");
    },
  );
  assert.equal(response.status, 500);
  assert.equal(recentErrors()[0].error?.message, "handler exploded");
});

test("expected client errors are not recorded as server errors", () => {
  assert.equal(apiError(new PublicApiError("Nope.", 404)).status, 404);
  assert.equal(apiError(new SyntaxError("bad")).status, 400);
  assert.equal(recentErrors().length, 0);
});
