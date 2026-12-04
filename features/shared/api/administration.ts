import type { Administration, ServerSettings } from "@/domain/types";
import type { CatalogueUpdateState, UpdateState } from "@/domain/updates";
import { requestJson, json } from "./transport";
import type { RecentErrorsState } from "@/domain/logs";
export async function getAdministration(): Promise<Administration> {
  return requestJson("/api/admin");
}

export async function createManagedAccount(input: {
  username: string;
  displayName: string;
  password: string;
}) {
  return requestJson<Administration>("/api/admin", json("POST", input));
}

export async function updateManagedAccount(input: {
  action: "update";
  id: string;
  username?: string;
  displayName?: string;
  password?: string;
  isAdmin?: boolean;
}) {
  return requestJson<Administration>("/api/admin", json("PATCH", input));
}

export async function setRegistration(registrationEnabled: boolean) {
  return requestJson<Administration>(
    "/api/admin",
    json("PATCH", { action: "set-registration", registrationEnabled }),
  );
}

export async function setServerSettings(serverSettings: ServerSettings) {
  return requestJson<Administration>(
    "/api/admin",
    json("PATCH", { action: "set-server-settings", serverSettings }),
  );
}

export async function deleteManagedAccount(id: string) {
  return requestJson<Administration>(
    `/api/admin?id=${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );
}

/** Application update status from the root update broker. */
export async function getApplicationUpdates() {
  return requestJson<UpdateState>("/api/admin/updates");
}

export async function startApplicationUpdate() {
  return requestJson<UpdateState>(
    "/api/admin/updates",
    json("POST", { action: "start" }),
  );
}

/** 5etools bestiary and token checkout status. */
export async function getCatalogueUpdates() {
  return requestJson<CatalogueUpdateState>("/api/admin/catalogue-updates");
}

export async function runCatalogueUpdate(action: "check" | "update" | "maps") {
  return requestJson<CatalogueUpdateState>(
    "/api/admin/catalogue-updates",
    json("POST", { action }),
  );
}

/** Errors and warnings the server kept in memory since it started. */
export async function getRecentErrors() {
  return requestJson<RecentErrorsState>("/api/admin/logs");
}

export async function clearRecentErrors() {
  return requestJson<RecentErrorsState>("/api/admin/logs", {
    method: "DELETE",
  });
}
