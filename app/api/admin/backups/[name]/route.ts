import { requireAdministrator } from "@/server/identity/accounts";
import { apiJson } from "@/server/http/http";
import { withApiUser } from "@/server/http/api-handler";
import {
  deleteBackup,
  downloadBackup,
  listBackups,
} from "@/server/administration/backups";
import { recordAuditEvent } from "@/server/support/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ name: string }> };

// Streams the backup folder as a .tar.gz archive.
export const GET = withApiUser(
  async ({ database, user }, { params }: Context) => {
    const { name } = await params;
    requireAdministrator(database, user.userId);
    const response = downloadBackup(name);
    recordAuditEvent(database, {
      actorUserId: user.userId,
      resourceType: "backup",
      resourceId: name,
      action: "backup-downloaded",
    });
    return response;
  },
  { admin: true },
);

export const DELETE = withApiUser(
  async ({ database, user }, { params }: Context) => {
    const { name } = await params;
    requireAdministrator(database, user.userId);
    deleteBackup(name);
    recordAuditEvent(database, {
      actorUserId: user.userId,
      resourceType: "backup",
      resourceId: name,
      action: "backup-deleted",
    });
    return apiJson(listBackups());
  },
  { admin: true, rateLimit: "backupDelete" },
);
