"use client";

import { DropdownMenu } from "radix-ui";
import { ChevronDown, ChevronRight, Keyboard, Save, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SaveStatus } from "@/features/shared/save-status";
import type { ZeroHpPolicy } from "@/domain/combat";
import type { EncounterAction } from "./combat-state";
import { Kbd } from "./shortcut-help";

const menuItem =
  "cursor-pointer rounded px-3 py-2 text-sm outline-none data-[highlighted]:bg-white/10";

/** The sticky bar with the round, the current turn and the turn actions. */
export function TurnControls({
  round,
  current,
  editable,
  busy,
  dirty,
  canAdvance,
  zeroHpPolicy,
  onZeroHpPolicyChange,
  onShowHelp,
  onUndo,
  onEncounterAction,
  onSave,
  onNextTurn,
}: {
  round: number;
  current: string;
  editable: boolean;
  busy: boolean;
  dirty: boolean;
  canAdvance: boolean;
  zeroHpPolicy: ZeroHpPolicy;
  onZeroHpPolicyChange: (policy: ZeroHpPolicy) => void;
  onShowHelp: () => void;
  onUndo: () => void;
  onEncounterAction: (action: EncounterAction) => void;
  onSave: () => void;
  onNextTurn: () => void;
}) {
  return (
    <div
      aria-label="Combat turn controls"
      className="sticky top-16 z-20 flex flex-wrap items-center gap-2 sm:gap-4 rounded-xl border border-amber-300/20 bg-[#17171a]/95 p-4 shadow-lg backdrop-blur lg:top-0"
    >
      <div>
        <p className="text-xs uppercase text-stone-400">Round</p>
        <p className="font-serif text-2xl text-amber-200">{round}</p>
      </div>
      <div className="h-10 w-px bg-white/10" />
      <div className="min-w-0 flex-1">
        <p className="text-xs uppercase text-stone-400">Current turn</p>
        <p className="truncate">{current}</p>
      </div>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Keyboard shortcuts"
        title="Keyboard shortcuts (?)"
        className="hidden pointer-fine:inline-flex"
        onClick={onShowHelp}
      >
        <Keyboard />
      </Button>
      {editable && (
        <div className="flex flex-wrap gap-2">
          <label className="flex items-center gap-2 text-xs text-stone-300">
            At 0 HP
            <select
              aria-label="Zero HP turn handling"
              disabled={busy}
              value={zeroHpPolicy}
              className="h-9 max-w-48 rounded-md border border-white/10 bg-[#151820] px-2 text-sm"
              onChange={(event) =>
                onZeroHpPolicyChange(event.target.value as ZeroHpPolicy)
              }
            >
              <option value="skip-all">Skip everyone</option>
              <option value="include-players">Keep Player turns</option>
              <option value="include-all">Keep all turns</option>
            </select>
          </label>
          <Button
            variant="outline"
            onClick={onUndo}
            disabled={busy}
            title="Undo the last saved combat change (U)"
          >
            <Undo2 /> Undo
          </Button>
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <Button variant="outline" disabled={busy}>
                Encounter actions <ChevronDown />
              </Button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="end"
                sideOffset={4}
                className="z-50 min-w-56 rounded-lg border border-white/10 bg-[#151820] p-1 text-stone-100 shadow-lg"
              >
                <DropdownMenu.Item
                  className={menuItem}
                  onSelect={() => onEncounterAction("rounds")}
                >
                  Reset rounds
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  className={menuItem}
                  onSelect={() => onEncounterAction("monsters")}
                >
                  Clear monsters
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  className={`${menuItem} text-red-300`}
                  onSelect={() => onEncounterAction("combat")}
                >
                  Clear combat
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
          <SaveStatus dirty={dirty} saving={busy} label="Combat" />
          <Button onClick={onSave} disabled={busy} title="Save (Ctrl/⌘+S)">
            <Save /> Save
          </Button>
          <Button
            onClick={onNextTurn}
            disabled={busy || !canAdvance}
            className="bg-[#d75b42] hover:bg-[#ec6b50]"
            title="Next turn (N)"
          >
            Next turn <ChevronRight />
            <span aria-hidden className="hidden pointer-fine:xl:inline">
              <Kbd>N</Kbd>
            </span>
          </Button>
        </div>
      )}
    </div>
  );
}
