import { getHeapStatistics } from "node:v8";
import { assertJsonStructure, assertJsonTextStructure } from "./validation.ts";
import { CombatCapacityError } from "../../domain/combat.ts";
import { JSON_BODY_LIMIT } from "../../domain/limits.ts";
import { ZodError } from "zod";
import { AuthorizationError } from "../campaigns/access.ts";
import { ResourceNotFoundError, RevisionConflictError } from "./conflicts.ts";
import { PublicApiError, RequestTooLargeError } from "./errors.ts";
import { currentRequestContext, logger } from "../support/logger.ts";

export type ApiContext = {
  userId: string;
  isAdmin: boolean;
};

export function apiJson(value: unknown, status = 200): Response {
  return Response.json(value, {
    status,
    headers: {
      "cache-control": "private, no-store, max-age=0",
      pragma: "no-cache",
      vary: "Cookie",
    },
  });
}

export function apiError(error: unknown): Response {
  if (error instanceof Error && "errcode" in error && error.errcode === 13) {
    logger.error("Database storage limit reached", { error, status: 413 });
    return apiJson(
      {
        error:
          "Database storage limit reached. Remove unused data or contact the host administrator.",
      },
      413,
    );
  }
  if (error instanceof CombatCapacityError)
    return apiJson({ error: error.message }, 400);
  if (error instanceof RequestTooLargeError)
    return apiJson({ error: error.message }, 413);
  if (error instanceof ZodError)
    return apiJson(
      {
        error: "The request is invalid.",
        issues: error.issues.slice(0, 8).map((issue) => ({
          code: issue.code,
          message: issue.message.slice(0, 200),
          path: issue.path
            .slice(0, 16)
            .map((part) =>
              typeof part === "string" ? part.slice(0, 80) : part,
            ),
        })),
      },
      400,
    );
  if (error instanceof RevisionConflictError)
    return apiJson(
      {
        error: error.message,
        code: "revision_conflict",
        resourceType: error.resourceType,
        resourceId: error.resourceId,
        expectedRevision: error.expectedRevision,
        actualRevision: error.actualRevision,
      },
      409,
    );
  if (error instanceof ResourceNotFoundError)
    return apiJson({ error: error.message, code: "not_found" }, 404);
  if (error instanceof AuthorizationError)
    return apiJson({ error: error.message, code: "forbidden" }, 403);
  if (error instanceof SyntaxError)
    return apiJson({ error: "The request body is not valid JSON." }, 400);
  if (error instanceof PublicApiError) {
    if (error.status >= 500)
      logger.warn(error.message, { error, status: error.status, recent: true });
    return apiJson({ error: error.message }, error.status);
  }
  logger.error("Unexpected API error", { error, status: 500 });
  const requestId = currentRequestContext()?.requestId;
  return apiJson(
    {
      error: "The request could not be completed.",
      ...(requestId ? { requestId } : {}),
    },
    500,
  );
}

export async function jsonBody(
  request: Request,
  maximumBytes = JSON_BODY_LIMIT,
): Promise<unknown> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("application/json"))
    throw new PublicApiError("Content-Type must be application/json.", 415);
  const heap = getHeapStatistics();
  const safeBytes = Math.max(
    0,
    Math.floor(
      (heap.heap_size_limit - heap.used_heap_size - 32 * 1024 * 1024) / 8,
    ),
  );
  const bytes = await boundedRequestBytes(
    request,
    Math.min(maximumBytes, safeBytes),
  );
  const text = new TextDecoder().decode(bytes);
  assertJsonTextStructure(text);
  const value: unknown = JSON.parse(text);
  assertJsonStructure(value);
  return value;
}

export async function boundedRequestBytes(
  request: Request,
  maximumBytes: number,
): Promise<Uint8Array> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maximumBytes)
    throw new RequestTooLargeError();
  if (!request.body) throw new SyntaxError("The request body is empty.");

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maximumBytes) {
      await reader.cancel();
      throw new RequestTooLargeError();
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}
