import { createConnection } from "node:net";
import type {
  CatalogueUpdateState,
  UpdateState,
} from "../../domain/updates.ts";
import {
  requestUpdateService,
  type UpdateServiceAction,
} from "./update-client.ts";

export function updateRequest(
  action: UpdateServiceAction,
  actor?: string,
): Promise<UpdateState> {
  return requestUpdateService(
    createConnection("/run/dm-command-table-updater/control.sock"),
    action,
    actor,
  );
}

/** The 5etools part of a broker answer. Brokers installed before 12.5 omit it. */
export function catalogueState(state: UpdateState): CatalogueUpdateState {
  return {
    available: state.available,
    supported: Boolean(state.catalogue),
    mapsSupported: Boolean(state.catalogue?.features?.includes("maps")),
    job: state.catalogue?.job ?? null,
  };
}

/** Starts a 5etools check or update; an older broker rejects the action. */
export async function catalogueRequest(
  action: "status" | "catalogue-check" | "catalogue-update" | "catalogue-maps",
  actor?: string,
): Promise<CatalogueUpdateState> {
  return catalogueState(await updateRequest(action, actor));
}
