import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import type { RecentErrorEntry } from "../../domain/logs.ts";

/**
 * Structured server logging.
 *
 * Every entry is one JSON line on stdout (info, debug) or stderr (warn,
 * error). Under systemd the line is prefixed with a syslog priority such as
 * `<3>`, so journald stores the right level and `journalctl -p err` works.
 * Errors are also kept in a small in-memory ring buffer for the
 * Administration "Recent errors" panel.
 */

export type LogLevel = "debug" | "info" | "warn" | "error";

export type LogFields = Record<string, unknown>;

export type RecentError = RecentErrorEntry;

export type RequestContext = {
  requestId: string;
  method: string;
  path: string;
  userId?: string;
};

const LEVELS: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};
const SYSLOG_PRIORITY: Record<LogLevel, number> = {
  debug: 7,
  info: 6,
  warn: 4,
  error: 3,
};
export const RECENT_ERROR_LIMIT = 200;
const STACK_LIMIT = 4000;
const TEXT_LIMIT = 1000;

type LoggerState = {
  recent: RecentError[];
  context: AsyncLocalStorage<RequestContext>;
  write: (level: LogLevel, line: string) => void;
};

/*
 * Next.js bundles each route separately, so a plain module-level variable
 * would give every route its own buffer. Keep one shared state per process.
 */
const STATE_KEY = Symbol.for("dm-command-table.logger");
function state(): LoggerState {
  const holder = globalThis as typeof globalThis & {
    [STATE_KEY]?: LoggerState;
  };
  holder[STATE_KEY] ??= {
    recent: [],
    context: new AsyncLocalStorage<RequestContext>(),
    write: defaultWrite,
  };
  return holder[STATE_KEY];
}

function defaultWrite(level: LogLevel, line: string) {
  const prefix = process.env.JOURNAL_STREAM
    ? `<${SYSLOG_PRIORITY[level]}>`
    : "";
  const stream =
    level === "warn" || level === "error" ? process.stderr : process.stdout;
  stream.write(`${prefix}${line}\n`);
}

function minimumLevel(): number {
  const configured = process.env.LOG_LEVEL?.toLowerCase();
  if (configured && configured in LEVELS) return LEVELS[configured as LogLevel];
  return process.env.NODE_ENV === "test" ? LEVELS.warn : LEVELS.info;
}

function clip(text: string, limit = TEXT_LIMIT) {
  return text.length > limit ? `${text.slice(0, limit)}…` : text;
}

export function serializeError(error: unknown): {
  name: string;
  message: string;
  stack?: string;
} {
  if (error instanceof Error)
    return {
      name: error.name,
      message: clip(error.message),
      stack: error.stack ? clip(error.stack, STACK_LIMIT) : undefined,
    };
  return { name: "NonError", message: clip(String(error)) };
}

const SECRET_KEY = /password|token|secret|cookie|authorization/i;
// Deep enough for request details; anything below is summarised.
const FIELD_DEPTH = 4;

function safeValue(value: unknown, depth: number): unknown {
  if (value instanceof Error) return serializeError(value);
  if (typeof value === "string") return clip(value);
  const plain =
    Array.isArray(value) ||
    (typeof value === "object" &&
      value !== null &&
      [Object.prototype, null].includes(Object.getPrototypeOf(value)));
  // Dates, URLs and other objects serialise themselves.
  if (!plain) return value;
  if (depth >= FIELD_DEPTH) return "[truncated]";
  if (Array.isArray(value))
    return value.map((item) => safeValue(item, depth + 1));
  return safeFields(value as LogFields, depth + 1);
}

/** Clips long text and redacts secret-looking keys at every level. */
function safeFields(fields: LogFields, depth = 0): LogFields {
  const result: LogFields = {};
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    result[key] = SECRET_KEY.test(key) ? "[redacted]" : safeValue(value, depth);
  }
  return result;
}

function emit(level: LogLevel, message: string, fields: LogFields = {}) {
  const current = state();
  const context = current.context.getStore();
  const { error, recent, ...rest } = fields;
  const entry: LogFields = {
    time: new Date().toISOString(),
    level,
    msg: clip(message),
    ...(context
      ? {
          requestId: context.requestId,
          method: context.method,
          path: context.path,
          userId: context.userId,
        }
      : {}),
    ...safeFields(rest),
    ...(error === undefined ? {} : { error: serializeError(error) }),
  };
  if (level === "error" || (level === "warn" && recent === true))
    remember(entry, level);
  if (LEVELS[level] < minimumLevel()) return;
  let line: string;
  try {
    line = JSON.stringify(entry);
  } catch {
    line = JSON.stringify({ time: entry.time, level, msg: entry.msg });
  }
  try {
    current.write(level, line);
  } catch {
    // Logging must never take a request down with it.
  }
}

function remember(entry: LogFields, level: "warn" | "error") {
  const {
    time,
    msg,
    requestId,
    method,
    path,
    status,
    userId,
    error,
    level: _ignored,
    ...details
  } = entry;
  void _ignored;
  const recent = state().recent;
  recent.unshift({
    id: randomUUID(),
    time: String(time),
    level,
    message: String(msg),
    requestId: requestId as string | undefined,
    method: method as string | undefined,
    path: path as string | undefined,
    status: typeof status === "number" ? status : undefined,
    userId: userId as string | undefined,
    error: error as RecentError["error"],
    details: Object.keys(details).length ? details : undefined,
  });
  if (recent.length > RECENT_ERROR_LIMIT) recent.length = RECENT_ERROR_LIMIT;
}

export const logger = {
  debug: (message: string, fields?: LogFields) =>
    emit("debug", message, fields),
  info: (message: string, fields?: LogFields) => emit("info", message, fields),
  /** Pass `recent: true` to also show the warning in Recent errors. */
  warn: (message: string, fields?: LogFields) => emit("warn", message, fields),
  error: (message: string, fields?: LogFields) =>
    emit("error", message, fields),
};

/** Newest first. */
export function recentErrors(): RecentError[] {
  return state().recent.slice();
}

export function clearRecentErrors(): void {
  state().recent.length = 0;
}

export function currentRequestContext(): RequestContext | undefined {
  return state().context.getStore();
}

/** Attach the signed-in account to the current request's log lines. */
export function setRequestUser(userId: string): void {
  const context = state().context.getStore();
  if (context) context.userId = userId;
}

/** Test hook: capture log lines instead of writing them. */
export function setLogWriter(
  write: ((level: LogLevel, line: string) => void) | null,
): void {
  state().write = write ?? defaultWrite;
}

/**
 * Runs a route handler with a request id and logs one line when it ends:
 * method, path (without the query string), status and duration. Responses
 * get an `x-request-id` header so a user can quote it.
 */
export async function withRequestLog(
  request: Request,
  handler: () => Promise<Response> | Response,
): Promise<Response> {
  const started = performance.now();
  const context: RequestContext = {
    requestId: randomUUID().slice(0, 8),
    method: request.method.toUpperCase(),
    path: requestPath(request),
  };
  return state().context.run(context, async () => {
    let response: Response;
    try {
      response = await handler();
    } catch (error) {
      logger.error("Unhandled request error", { error, status: 500 });
      response = Response.json(
        {
          error: "The request could not be completed.",
          requestId: context.requestId,
        },
        { status: 500, headers: { "cache-control": "no-store" } },
      );
    }
    const durationMs = Math.round(performance.now() - started);
    const level: LogLevel =
      response.status >= 500 ? "warn" : durationMs > 5000 ? "warn" : "info";
    logger[level]("request", { status: response.status, durationMs });
    try {
      response.headers.set("x-request-id", context.requestId);
    } catch {
      // Some responses have immutable headers; the id is still in the log.
    }
    return response;
  });
}

function requestPath(request: Request) {
  try {
    return clip(new URL(request.url).pathname, 300);
  } catch {
    return "unknown";
  }
}
