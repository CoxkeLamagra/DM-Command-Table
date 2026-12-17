import type { BackupState } from "@/domain/backups";
import { requestJson, json } from "./transport";

/** Verified local backups on the server, newest first. */
export async function listBackups() {
  return requestJson<BackupState>("/api/admin/backups");
}

/** Starts a backup; poll `listBackups` until `creating` is false. */
export async function createBackup() {
  return requestJson<BackupState>(
    "/api/admin/backups",
    json("POST", { action: "create" }),
  );
}

export async function deleteBackup(name: string) {
  return requestJson<BackupState>(
    `/api/admin/backups/${encodeURIComponent(name)}`,
    { method: "DELETE" },
  );
}

/** Deletes several backups at once; an unknown name deletes none of them. */
export async function deleteBackups(names: string[]) {
  return requestJson<BackupState>(
    "/api/admin/backups",
    json("DELETE", { names }),
  );
}

/** Link that downloads one backup as a .tar.gz archive. */
export function backupDownloadUrl(name: string) {
  return `/api/admin/backups/${encodeURIComponent(name)}`;
}
