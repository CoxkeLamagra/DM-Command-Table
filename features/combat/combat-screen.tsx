"use client";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { Tabs } from "radix-ui";
import { Plus, Printer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  normalizeCombat,
  takesTurn,
  type CombatAction,
  type ZeroHpPolicy,
} from "@/domain/combat";
import { applyHitPointChange } from "@/domain/combat-runtime";
import { combatTokenGroups, monsterTokenUrl } from "@/domain/token-print";
import { TokenPrintDialog } from "@/features/bestiary/token-print-dialog";
import type { Combat, Combatant, MonsterSummary, Player } from "@/domain/types";
import {
  commandCombat,
  getCombat,
  getMonster,
  listMonsters,
  listPlayers,
  saveCombat,
  undoCombat,
} from "@/features/shared/api";
import {
  CombatantPicker,
  type CombatantSelection,
} from "@/features/shared/combatant-picker";
import {
  DraftAccount,
  useDraftRecovery,
} from "@/features/shared/draft-recovery";
import { isDraftDirty } from "@/features/shared/draft-state";
import { useUnsavedChanges } from "@/features/shared/unsaved-changes";
import { displayName, selectionAdditions, turnOrder } from "./combat-roster";
import {
  useCombatShortcuts,
  type CombatShortcutAction,
} from "./combat-shortcuts";
import {
  canAdvanceTurn,
  canUndoHitPoints,
  concentrationDc,
  patchCombatant,
  readTurnPolicy,
  recordHitPointChange,
  stepSelection,
  turnPolicyKey,
  undoHitPointChange,
  withoutCombatant,
  type EncounterAction,
  type HitPointUndo,
} from "./combat-state";
import { CombatantEditor } from "./combatant-editor";
import { EncounterActionDialog } from "./encounter-action-dialog";
import { InitiativeList } from "./initiative-list";
import { ShortcutHelp } from "./shortcut-help";
import { TurnControls } from "./turn-controls";

export function CombatScreen({
  campaignId,
  editable,
}: {
  campaignId: string;
  editable: boolean;
}) {
  const userId = useContext(DraftAccount);
  const policyKey = turnPolicyKey(userId, campaignId);
  const [zeroHpPolicy, setZeroHpPolicy] = useState<ZeroHpPolicy>(() =>
    readTurnPolicy(localStorage, policyKey),
  );
  const [combat, setCombat] = useState<Combat | null>(null);
  const [persisted, setPersisted] = useState<Combat | null>(null);
  const pending = useRef(false);
  const [hpUndo, setHpUndo] = useState<HitPointUndo | null>(null);
  const [confirmAction, setConfirmAction] = useState<EncounterAction | null>(
    null,
  );
  const dirty = !!combat && !!persisted && isDraftDirty(combat, persisted);
  useUnsavedChanges(dirty);
  const recovery = useDraftRecovery({
    campaignId,
    scope: "combat",
    value: combat,
    dirty,
    ready: !!persisted && editable,
    restore: (value) => {
      if (
        !value ||
        !Array.isArray(value.combatants) ||
        typeof value.name !== "string" ||
        value.campaignId !== campaignId
      )
        throw new Error("Invalid draft");
      setCombat(normalizeCombat(value));
    },
  });
  const [players, setPlayers] = useState<Player[]>([]);
  const [monsters, setMonsters] = useState<MonsterSummary[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [mobileView, setMobileView] = useState("initiative");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [printingTokens, setPrintingTokens] = useState(false);
  const [hpMode, setHpMode] = useState<"damage" | "heal">("damage");
  useEffect(() => {
    let live = true;
    void Promise.all([
      getCombat(campaignId),
      listPlayers(campaignId),
      listMonsters(campaignId),
    ])
      .then(([next, campaignPlayers, bestiary]) => {
        if (live) {
          setCombat(normalizeCombat(next));
          setPersisted(normalizeCombat(next));
          setPlayers(campaignPlayers);
          setMonsters(bestiary);
          setSelectedId(next.combatants[0]?.id ?? "");
        }
      })
      .catch(report);
    return () => {
      live = false;
    };
  }, [campaignId]);
  function report(error: unknown) {
    toast.error(
      error instanceof Error ? error.message : "Combat update failed.",
    );
  }
  const ordered = useMemo(() => turnOrder(combat), [combat]);
  const active = ordered[combat?.turn ?? 0];
  const selected =
    ordered.find(({ id }) => id === selectedId) ?? active ?? ordered[0];
  function patchCombat(values: Partial<Combat>) {
    if (pending.current) return;
    setCombat((current) => (current ? { ...current, ...values } : current));
  }
  function patchSelected(values: Partial<Combatant>) {
    if (!selected || pending.current) return;
    setCombat((current) =>
      current ? patchCombatant(current, selected.id, values) : current,
    );
  }
  async function persist(next: Combat, action: string, command?: CombatAction) {
    if (pending.current) return null;
    pending.current = true;
    setBusy(true);
    try {
      const saved = normalizeCombat(
        command
          ? await commandCombat(
              campaignId,
              normalizeCombat(next),
              command,
              zeroHpPolicy,
            )
          : await saveCombat(campaignId, normalizeCombat(next), action),
      );
      setCombat(saved);
      setPersisted(saved);
      return saved;
    } catch (error) {
      report(error);
      return null;
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  async function save() {
    if (combat && (await persist(combat, "details_updated")))
      toast.success("Combat saved");
  }
  async function nextTurn() {
    if (!combat || !canAdvanceTurn(ordered, zeroHpPolicy)) return;
    const saved = await persist(combat, "next_turn", "next-turn");
    if (saved) {
      setSelectedId(saved.combatants[saved.turn]?.id ?? "");
      setMobileView("details");
    }
  }

  function adjustHp(amount: number, action: "damage" | "heal") {
    if (!selected || pending.current) return;
    try {
      const next = applyHitPointChange(selected, amount, action);
      const change = recordHitPointChange(selected, next);
      if (!change) return;
      setHpUndo(change);
      patchSelected(next);
      if (action === "damage" && change.before.runtime?.concentration)
        toast.info(
          `Concentration check for ${selected.name}: DC ${concentrationDc(amount)}. Resolve manually.`,
        );
    } catch (error) {
      report(error);
    }
  }
  function undoHp() {
    if (!hpUndo || pending.current) return;
    setCombat((current) =>
      current ? undoHitPointChange(current, hpUndo) : current,
    );
    setHpUndo(null);
  }
  async function doUndo() {
    if (
      pending.current ||
      (dirty &&
        !window.confirm(
          "Undo the last saved combat change? Your unsaved combat edits will be discarded.",
        ))
    )
      return;
    pending.current = true;
    setBusy(true);
    try {
      const restored = normalizeCombat(
        await undoCombat(campaignId, combat?.revision ?? 1),
      );
      setCombat(restored);
      setPersisted(restored);
      setHpUndo(null);
      setSelectedId(
        restored.combatants[restored.turn]?.id ??
          restored.combatants[0]?.id ??
          "",
      );
      toast.success("Last combat change undone");
    } catch (error) {
      report(error);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  async function resetRounds() {
    if (combat) await persist(combat, "rounds_reset", "reset-rounds");
  }
  async function clear(kind?: "monster") {
    if (!combat) return;
    const saved = await persist(
      combat,
      kind ? "monsters_cleared" : "combat_cleared",
      kind ? "remove-monsters" : "clear",
    );
    if (saved) setSelectedId(saved.combatants[0]?.id ?? "");
  }
  async function removeSelected() {
    if (!combat || !selected) return;
    const saved = await persist(
      withoutCombatant(combat, selected.id),
      "combatant_removed",
    );
    if (saved) setSelectedId(saved.combatants[0]?.id ?? "");
  }
  async function addChosen(selection: CombatantSelection) {
    if (!combat || pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      let details: Awaited<ReturnType<typeof getMonster>>[];
      try {
        details = await Promise.all(
          selection.monsters.map(({ id }) => getMonster(campaignId, id)),
        );
      } catch (error) {
        report(error);
        return;
      }
      const additions = selectionAdditions(combat, players, details, selection);
      if (additions.length) {
        setCombat({
          ...combat,
          combatants: [...combat.combatants, ...additions],
        });
        setSelectedId(additions.at(-1)?.id ?? "");
        setMobileView("details");
      }
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function focusField(label: string) {
    setMobileView("details");
    const focus = () => {
      const field = document.querySelector<HTMLInputElement>(
        `input[aria-label="${label}"]:not(:disabled)`,
      );
      field?.focus();
      field?.select();
      return !!field && document.activeElement === field;
    };
    // The field is usually on screen already; on a phone the Details tab
    // has to render first.
    if (!focus()) requestAnimationFrame(focus);
  }
  function moveSelection(step: number) {
    const next = stepSelection(ordered, selected?.id, step);
    if (next) showRow(next.id);
  }
  function showRow(id: string) {
    const rowFocused = !!(document.activeElement as HTMLElement | null)?.dataset
      ?.combatantRow;
    setSelectedId(id);
    requestAnimationFrame(() => {
      const row = document.querySelector<HTMLElement>(
        `[data-combatant-row="${CSS.escape(id)}"]`,
      );
      row?.scrollIntoView({ block: "nearest" });
      if (rowFocused) row?.focus();
    });
  }
  function runShortcut(action: CombatShortcutAction) {
    switch (action) {
      case "help":
        setHelpOpen(true);
        return;
      case "select-next":
        return moveSelection(1);
      case "select-previous":
        return moveSelection(-1);
      case "select-active":
        if (active) showRow(active.id);
        return;
    }
    if (busy || pending.current) return;
    switch (action) {
      case "next-turn":
        return void nextTurn();
      case "save":
        return void save();
      case "undo":
        return void doUndo();
      case "undo-hp":
        return undoHp();
      case "add":
        return setPickerOpen(true);
      case "damage":
      case "heal":
        if (!selected) return;
        setHpMode(action);
        return focusField("Damage or healing amount");
      case "condition":
        if (selected) focusField("Condition name");
        return;
    }
  }
  useCombatShortcuts({ editable: editable && !!combat, run: runShortcut });

  if (!combat)
    return (
      <div className="grid min-h-96 place-items-center text-stone-400">
        Loading combat tracker…
      </div>
    );
  return (
    <div className="mx-auto w-full max-w-[1500px] space-y-5">
      {recovery.banner}
      <header className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-300">
            Live encounter
          </p>
          <Input
            aria-label="Encounter name"
            className="mt-2 h-11 max-w-md font-serif text-2xl md:text-2xl"
            value={combat.name}
            disabled={!editable || busy}
            onChange={(event) => patchCombat({ name: event.target.value })}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {combat.combatants.some(({ kind }) => kind !== "player") && (
            <Button
              variant="outline"
              onClick={() => setPrintingTokens(true)}
              title="Print this encounter's monster tokens on A4"
            >
              <Printer /> Print tokens
            </Button>
          )}
          {editable && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => setPickerOpen(true)}
              title="Add combatants (A)"
            >
              <Plus /> Add combatants
            </Button>
          )}
        </div>
      </header>
      <TurnControls
        round={combat.round}
        current={active ? displayName(active) : "No combatants"}
        editable={editable}
        busy={busy}
        dirty={dirty}
        canAdvance={canAdvanceTurn(ordered, zeroHpPolicy)}
        zeroHpPolicy={zeroHpPolicy}
        onZeroHpPolicyChange={(value) => {
          setZeroHpPolicy(value);
          try {
            localStorage.setItem(policyKey, value);
          } catch {
            toast.error(
              "Turn preference could not be remembered in this browser.",
            );
          }
        }}
        onShowHelp={() => setHelpOpen(true)}
        onUndo={doUndo}
        onEncounterAction={setConfirmAction}
        onSave={save}
        onNextTurn={nextTurn}
      />
      {active && active.hitPoints <= 0 && takesTurn(active, zeroHpPolicy) && (
        <p
          role="status"
          className="rounded-lg border border-violet-400/30 bg-violet-400/10 p-3 text-sm"
        >
          {active.name} is at 0 HP and still has a turn. Check death saves or
          other start-of-turn effects as appropriate; resolve these manually.
        </p>
      )}
      <Tabs.Root value={mobileView} onValueChange={setMobileView}>
        <Tabs.List
          aria-label="Combat view"
          className="mb-4 flex gap-2 rounded-lg bg-white/5 p-1 xl:hidden"
        >
          <Tabs.Trigger
            value="initiative"
            className="flex-1 rounded px-3 py-2 text-sm data-[state=active]:bg-white/10 data-[state=active]:text-amber-200"
          >
            Initiative ({ordered.length})
          </Tabs.Trigger>
          <Tabs.Trigger
            value="details"
            className="flex-1 rounded px-3 py-2 text-sm data-[state=active]:bg-white/10 data-[state=active]:text-amber-200"
          >
            Details
          </Tabs.Trigger>
        </Tabs.List>
        <div className="grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,7fr)]">
          <Tabs.Content
            value="initiative"
            forceMount
            className="min-w-0 space-y-2 data-[state=inactive]:hidden xl:data-[state=inactive]:block"
          >
            <InitiativeList
              ordered={ordered}
              turn={combat.turn}
              selectedId={selected?.id}
              players={players}
              monsters={monsters}
              onSelect={(id) => {
                setSelectedId(id);
                setMobileView("details");
              }}
            />
          </Tabs.Content>
          <Tabs.Content
            value="details"
            forceMount
            className="min-w-0 data-[state=inactive]:hidden xl:data-[state=inactive]:block"
          >
            <CombatantEditor
              key={selected?.id ?? "empty"}
              combatant={selected}
              editable={editable && !busy}
              adjustHp={adjustHp}
              undoHp={undoHp}
              canUndoHp={canUndoHitPoints(hpUndo, selected)}
              update={patchSelected}
              remove={removeSelected}
              hpMode={hpMode}
              resetHpMode={() => setHpMode("damage")}
            />
          </Tabs.Content>
        </div>
      </Tabs.Root>
      <EncounterActionDialog
        action={confirmAction}
        busy={busy}
        onCancel={() => setConfirmAction(null)}
        onConfirm={(action) => {
          setConfirmAction(null);
          setHpUndo(null);
          if (action === "rounds") void resetRounds();
          else void clear(action === "monsters" ? "monster" : undefined);
        }}
      />
      {printingTokens && (
        <TokenPrintDialog
          load={() =>
            Promise.all(
              combatTokenGroups(combat.combatants).map(async (group) => {
                if ((group.tokenUrl && group.type) || !group.monsterId)
                  return group;
                // Combatants added before snapshots: read the Bestiary entry.
                const monster = await getMonster(
                  campaignId,
                  group.monsterId,
                ).catch(() => null);
                return monster
                  ? {
                      ...group,
                      type: group.type || monster.type,
                      tokenUrl: group.tokenUrl ?? monsterTokenUrl(monster),
                    }
                  : group;
              }),
            )
          }
          onClose={() => setPrintingTokens(false)}
        />
      )}
      <ShortcutHelp
        open={helpOpen}
        onOpenChange={setHelpOpen}
        editable={editable}
      />
      <CombatantPicker
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        players={players}
        monsters={monsters}
        existingPlayerIds={
          new Set(
            combat.combatants.flatMap(({ playerId }) =>
              playerId ? [playerId] : [],
            ),
          )
        }
        onAdd={addChosen}
      />
    </div>
  );
}
