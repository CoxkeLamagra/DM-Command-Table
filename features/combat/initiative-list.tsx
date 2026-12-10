"use client";

import { Progress } from "@/components/ui/progress";
import { ConditionIcon } from "@/features/combat/condition-icons";
import type { Combatant, MonsterSummary, Player } from "@/domain/types";
import { displayName } from "./combat-roster";
import { combatantKindClasses, hitPointPercent } from "./combat-state";
import { combatantSummary } from "./combatant-summary";
import {
  conditionRuleTitle,
  useConditionRules,
} from "@/features/reference/condition-rules";

/** The initiative order: one selectable row per combatant. */
export function InitiativeList({
  ordered,
  turn,
  selectedId,
  players,
  monsters,
  onSelect,
}: {
  ordered: Combatant[];
  turn: number;
  selectedId: string | undefined;
  players: Player[];
  monsters: MonsterSummary[];
  onSelect: (id: string) => void;
}) {
  const conditionRule = useConditionRules();
  return (
    <>
      {ordered.map((item, index) => (
        <InitiativeRow
          conditionTitle={item.conditions
            .map(({ name }) => conditionRuleTitle(name, conditionRule(name)))
            .join("\n\n")}
          key={item.id}
          item={item}
          isTurn={index === turn}
          isSelected={selectedId === item.id}
          summary={combatantSummary(item, players, monsters)}
          onSelect={() => onSelect(item.id)}
        />
      ))}
      {!ordered.length && (
        <p className="rounded-lg border border-dashed border-white/10 p-5 text-sm text-stone-400">
          No combatants in initiative order.
        </p>
      )}
    </>
  );
}

function InitiativeRow({
  conditionTitle,
  item,
  isTurn,
  isSelected,
  summary,
  onSelect,
}: {
  /** Each condition with its rules text, shown when hovering its icon. */
  conditionTitle: string;
  item: Combatant;
  isTurn: boolean;
  isSelected: boolean;
  summary: string;
  onSelect: () => void;
}) {
  const kind = combatantKindClasses(item.kind);
  return (
    <button
      data-combatant-row={item.id}
      aria-pressed={isSelected}
      className={`record-row relative flex w-full items-center gap-3 rounded-xl border p-3 text-left transition ${kind.background} ${isSelected ? "border-sky-300/70 after:absolute after:inset-y-2 after:left-0 after:w-1 after:rounded-r-full after:bg-sky-300 after:content-['']" : "border-white/10 hover:border-white/20"} ${isTurn ? "outline outline-2 -outline-offset-2 outline-amber-300" : ""}`}
      onClick={onSelect}
    >
      <span
        className={`grid size-10 shrink-0 place-items-center rounded-full bg-black/30 font-mono text-sm ${kind.text}`}
      >
        {item.initiative}
      </span>
      <span className={`size-2.5 shrink-0 rounded-full ${kind.dot}`} />
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-2">
          <strong
            className={`truncate ${item.hitPoints <= 0 ? "text-red-300 line-through" : "text-stone-100"}`}
          >
            {displayName(item)}
          </strong>
          {isTurn && (
            <span className="rounded-full bg-amber-300/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-amber-200">
              Turn
            </span>
          )}
          {isSelected && (
            <span className="rounded-full bg-sky-300/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-sky-200">
              Viewing
            </span>
          )}
        </span>
        <span className="mt-1 block truncate text-xs text-stone-400">
          {summary}
          {item.runtime?.concentration && " · Concentrating"}
          {item.conditions.some((condition) => condition.saveDue) &&
            " · Save due"}
        </span>
      </span>
      <span className="w-20 shrink-0 text-right">
        <span className="block text-xs text-stone-200">
          {item.hitPoints}/{item.maximumHitPoints} HP
          {!!item.runtime?.temporaryHitPoints && (
            <span className="block text-sky-200">
              +{item.runtime.temporaryHitPoints} temp
            </span>
          )}
        </span>
        <Progress
          value={hitPointPercent(item)}
          className="mt-2 h-1.5 bg-white/10"
        />
      </span>
      {item.conditions.length > 0 && (
        <span className="flex text-violet-300" title={conditionTitle}>
          <ConditionIcon name={item.conditions[0].name} />
          {item.conditions.length > 1 && (
            <small>+{item.conditions.length - 1}</small>
          )}
        </span>
      )}
    </button>
  );
}
