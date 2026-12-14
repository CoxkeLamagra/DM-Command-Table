import { parseInput } from "../../../../server/http/validation.ts";
import { z } from "zod";
import { requireAdministrator } from "@/server/identity/accounts";
import { apiJson, jsonBody } from "@/server/http/http";
import { withApiUser } from "@/server/http/api-handler";
import { createBackup, listBackups } from "@/server/administration/backups";
import { recordAuditEvent } from "@/server/support/audit";
import { logger } from "@/server/support/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withApiUser(() => apiJson(listBackups()), { admin: true });

export const POST = withApiUser(
  async ({ request, database, user }) => {
    parseInput(
      z.object({ action: z.literal("create") }).strict(),
      await jsonBody(request, 1024),
    );
    requireAdministrator(database, user.userId);
    recordAuditEvent(database, {
      actorUserId: user.userId,
      resourceType: "backup",
      action: "backup-requested",
    });
    // The backup runs on after this answer; the page polls GET for the result.
    // Logged through the structured logger so it reaches Recent errors.
    createBackup().catch((error: unknown) =>
      logger.error("Backup from Administration failed", { error }),
    );
    return apiJson(listBackups(), 202);
  },
  { admin: true, rateLimit: "backupCreate" },
);
