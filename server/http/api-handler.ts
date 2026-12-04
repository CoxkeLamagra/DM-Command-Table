import type { DatabaseSync } from "node:sqlite";
import { getDatabase } from "../../db/sqlite.ts";
import type { User } from "../../domain/types.ts";
import { getUser } from "../identity/auth.ts";
import { apiError, apiJson } from "./http.ts";
import { rejectCrossOrigin } from "./origin.ts";
import { rateLimited, type RateLimitName } from "./request-security.ts";
import { setRequestUser, withRequestLog } from "../support/logger.ts";

export type AuthenticatedRequest = {
  request: Request;
  database: DatabaseSync;
  user: User;
};

const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** Whether a request only reads: no origin check or write budget applies. */
export function isReadRequest(request: Request): boolean {
  return READ_METHODS.has(request.method.toUpperCase());
}

/**
 * Shared front door for authenticated API route files: rejects cross-site
 * mutations, resolves the signed-in account (401, or 403 for `admin` routes),
 * charges an optional rate-limit budget and maps thrown errors to the JSON
 * error shape. Every request is logged with its status and duration.
 * Extra Next.js arguments (route params) pass through.
 */
export function withApiUser<Args extends unknown[]>(
  handler: (
    input: AuthenticatedRequest,
    ...args: Args
  ) => Promise<Response> | Response,
  options: { admin?: boolean; rateLimit?: RateLimitName } = {},
) {
  return (request: Request, ...args: Args): Promise<Response> =>
    withRequestLog(request, () => handle(request, ...args));
  async function handle(request: Request, ...args: Args): Promise<Response> {
    if (!isReadRequest(request)) {
      const originError = rejectCrossOrigin(request);
      if (originError) return originError;
    }
    try {
      const database = getDatabase();
      const user = await getUser(database);
      if (user) setRequestUser(user.userId);
      if (options.admin && !user?.isAdmin)
        return apiJson({ error: "Administrator access required." }, 403);
      if (!user) return apiJson({ error: "Authentication required." }, 401);
      if (options.rateLimit) {
        const limited = rateLimited(
          database,
          request,
          options.rateLimit,
          user.userId,
        );
        if (limited) return limited;
      }
      return await handler({ request, database, user }, ...args);
    } catch (error) {
      return apiError(error);
    }
  }
}
