import { apiJson } from "@/server/http/http";
import { withApiUser } from "@/server/http/api-handler";
import { requireAdministrator } from "@/server/identity/accounts";
import {
  clearRecentErrors,
  logger,
  recentErrors,
} from "@/server/support/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function state() {
  return {
    errors: recentErrors(),
    startedAt: new Date(Date.now() - process.uptime() * 1000).toISOString(),
  };
}

export const GET = withApiUser(
  ({ database, user }) => {
    requireAdministrator(database, user.userId);
    return apiJson(state());
  },
  { admin: true },
);

export const DELETE = withApiUser(
  ({ database, user }) => {
    requireAdministrator(database, user.userId);
    clearRecentErrors();
    logger.info("Recent errors cleared");
    return apiJson(state());
  },
  { admin: true, rateLimit: "adminDelete" },
);
