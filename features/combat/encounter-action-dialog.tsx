"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ENCOUNTER_ACTIONS, type EncounterAction } from "./combat-state";

/** Confirmation for Reset rounds, Clear monsters and Clear combat. */
export function EncounterActionDialog({
  action,
  busy,
  onCancel,
  onConfirm,
}: {
  action: EncounterAction | null;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (action: EncounterAction) => void;
}) {
  const copy = ENCOUNTER_ACTIONS[action ?? "combat"];
  return (
    <Dialog
      open={!!action}
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      <DialogContent className="border-white/10 bg-[#151820] text-stone-100">
        <DialogHeader>
          <DialogTitle>{copy.title}</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-stone-400">
          {copy.description} You can reverse this using Undo.
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            disabled={busy}
            onClick={() => {
              if (action) onConfirm(action);
            }}
          >
            Confirm
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
