"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Tooltip } from "radix-ui";
import { loadConditionRules } from "@/features/shared/api";
import {
  blocksPlainText,
  normalizeSearch,
  type EditionFilter,
  type ReferenceDetail,
} from "@/domain/rules-reference";
import { ReferenceBlocks } from "./reference-content";
import { useReference } from "./reference-drawer";
import { useReferencePreferences } from "./reference-preferences";

/** Combat's own names for conditions the rules call something else. */
const ALIASES: Record<string, string> = {
  concentrating: "concentration",
  exhausted: "exhaustion",
};

export function conditionRuleName(name: string): string {
  const key = normalizeSearch(name)
    .replace(/\s*\(.*\)$/, "")
    .replace(/\s+\d+$/, "");
  return ALIASES[key] ?? key;
}

const cache = new Map<EditionFilter, Promise<Map<string, ReferenceDetail>>>();
function conditionRules(edition: EditionFilter) {
  let found = cache.get(edition);
  if (!found) {
    found = loadConditionRules(edition).then((list) => {
      const byName = new Map<string, ReferenceDetail>();
      // The list is sorted by name; with "both editions" the newer one wins.
      for (const entry of list) {
        const key = normalizeSearch(entry.name);
        const existing = byName.get(key);
        if (!existing || entry.edition === "2024") byName.set(key, entry);
      }
      return byName;
    });
    found.catch(() => cache.delete(edition));
    cache.set(edition, found);
  }
  return found;
}

/**
 * Looks up conditions by Combat's names in the chosen edition. The function
 * answers null until the list has loaded and for names the rules do not know.
 */
export function useConditionRules(): (name: string) => ReferenceDetail | null {
  const { edition } = useReferencePreferences();
  const [rules, setRules] = useState<Map<string, ReferenceDetail> | null>(null);
  useEffect(() => {
    let active = true;
    conditionRules(edition).then(
      (value) => active && setRules(value),
      () => active && setRules(new Map()),
    );
    return () => {
      active = false;
    };
  }, [edition]);
  return (name) => rules?.get(conditionRuleName(name)) ?? null;
}

/** "Prone: A prone creature's only movement option…" for a native tooltip. */
export function conditionRuleTitle(
  name: string,
  rule: ReferenceDetail | null,
): string {
  return rule ? `${name}: ${blocksPlainText(rule.blocks)}` : name;
}

/** The rules text of a condition in the chosen edition, or null when unknown. */
export function useConditionRule(name: string): ReferenceDetail | null {
  return useConditionRules()(name);
}

/**
 * A condition name that shows its rules text on hover or focus and opens it
 * in the rules lookup on click. Names the rules do not know stay plain text.
 */
export function ConditionRule({
  name,
  children,
}: {
  name: string;
  children: ReactNode;
}) {
  const rule = useConditionRule(name);
  const reference = useReference();
  if (!rule) return <>{children}</>;
  return (
    <Tooltip.Provider delayDuration={250}>
      <Tooltip.Root>
        <Tooltip.Trigger asChild>
          <button
            type="button"
            className="cursor-help underline decoration-dotted decoration-current/50 underline-offset-2"
            aria-label={`${name}: show the rules`}
            onClick={() =>
              reference?.open({
                kind: "condition",
                name: rule.name,
                source: rule.source,
              })
            }
          >
            {children}
          </button>
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content
            side="bottom"
            align="start"
            sideOffset={6}
            collisionPadding={12}
            className="z-50 max-h-[60vh] max-w-sm overflow-y-auto rounded-lg border border-white/10 bg-[#151820] p-3 text-xs leading-relaxed text-stone-200 shadow-xl"
          >
            <p className="font-serif text-sm text-amber-100">
              {rule.name}
              <span className="ml-2 font-sans text-[10px] text-stone-500">
                {rule.source}
              </span>
            </p>
            <ReferenceBlocks blocks={rule.blocks} />
            <p className="mt-1 text-[10px] text-stone-500">
              Click to open in the rules lookup.
            </p>
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}
