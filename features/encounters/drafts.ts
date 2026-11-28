import type { PreparedEncounter } from "@/domain/types";

export type EncounterDraftController = {
  snapshot: () => PreparedEncounter[];
  reconcile: (
    submitted: PreparedEncounter[],
    saved: PreparedEncounter[],
  ) => void;
};
