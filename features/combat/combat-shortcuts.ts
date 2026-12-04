"use client";

import { useEffect, useRef } from "react";

/**
 * Keyboard shortcuts for the Combat screen. This table drives both the key
 * handling below and the "Keyboard shortcuts" help dialog, so they cannot
 * drift apart.
 */
export type CombatShortcutAction =
  | "next-turn"
  | "select-next"
  | "select-previous"
  | "select-active"
  | "damage"
  | "heal"
  | "undo-hp"
  | "undo"
  | "condition"
  | "add"
  | "save"
  | "help";

export type CombatShortcut = {
  action: CombatShortcutAction;
  /** Keys as shown in the help dialog. */
  keys: string[];
  label: string;
  /** Only available to members who can edit this campaign's combat. */
  editOnly: boolean;
};

export const COMBAT_SHORTCUTS: CombatShortcut[] = [
  { action: "next-turn", keys: ["N"], label: "Next turn", editOnly: true },
  {
    action: "select-next",
    keys: ["↓", "J"],
    label: "Select the next combatant",
    editOnly: false,
  },
  {
    action: "select-previous",
    keys: ["↑", "K"],
    label: "Select the previous combatant",
    editOnly: false,
  },
  {
    action: "select-active",
    keys: ["T"],
    label: "Select whoever's turn it is",
    editOnly: false,
  },
  {
    action: "damage",
    keys: ["D"],
    label: "Damage: type an amount, then Enter",
    editOnly: true,
  },
  {
    action: "heal",
    keys: ["H"],
    label: "Heal: type an amount, then Enter",
    editOnly: true,
  },
  {
    action: "undo-hp",
    keys: ["Shift", "U"],
    label: "Undo the last HP change",
    editOnly: true,
  },
  {
    action: "undo",
    keys: ["U"],
    label: "Undo the last saved combat change",
    editOnly: true,
  },
  {
    action: "condition",
    keys: ["C"],
    label: "Add a condition to the selected combatant",
    editOnly: true,
  },
  { action: "add", keys: ["A"], label: "Add combatants", editOnly: true },
  {
    action: "save",
    keys: ["Ctrl/⌘", "S"],
    label: "Save (also while typing)",
    editOnly: true,
  },
  {
    action: "help",
    keys: ["?"],
    label: "Show keyboard shortcuts",
    editOnly: false,
  },
];

/** Maps a key press (outside text fields) to a shortcut action. */
export function shortcutForKey(
  event: Pick<KeyboardEvent, "key" | "shiftKey">,
): CombatShortcutAction | null {
  switch (event.key) {
    case "ArrowDown":
      return "select-next";
    case "ArrowUp":
      return "select-previous";
    case "?":
      return "help";
  }
  switch (event.key.toLowerCase()) {
    case "n":
      return "next-turn";
    case "j":
      return "select-next";
    case "k":
      return "select-previous";
    case "t":
      return "select-active";
    case "d":
      return "damage";
    case "h":
      return "heal";
    case "u":
      return event.shiftKey ? "undo-hp" : "undo";
    case "c":
      return "condition";
    case "a":
      return "add";
  }
  return null;
}

const REPEATABLE: ReadonlySet<CombatShortcutAction> = new Set([
  "select-next",
  "select-previous",
]);

export function isTextEntry(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target instanceof HTMLTextAreaElement) return true;
  if (target instanceof HTMLSelectElement) return true;
  if (target instanceof HTMLInputElement)
    return !["button", "checkbox", "radio", "reset", "submit"].includes(
      target.type,
    );
  return false;
}

/**
 * An open dialog or menu owns the keyboard, so shortcuts stand aside. The
 * rules lookup is a side panel (`aria-modal="false"`): Combat keeps its
 * shortcuts while it is open, except for keys pressed inside it.
 */
function overlayOpen() {
  return !!document.querySelector(
    '[role="dialog"]:not([aria-modal="false"]), [role="alertdialog"], [role="menu"], [role="listbox"]',
  );
}

const insidePanel = (target: EventTarget | null) =>
  target instanceof Element && !!target.closest('[aria-modal="false"]');

export function useCombatShortcuts({
  editable,
  run,
}: {
  editable: boolean;
  run: (action: CombatShortcutAction) => void;
}) {
  const latest = useRef({ editable, run });
  useEffect(() => {
    latest.current = { editable, run };
  });
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing) return;
      const { editable, run } = latest.current;
      const modifier = event.ctrlKey || event.metaKey;
      if (modifier && !event.altKey && event.key.toLowerCase() === "s") {
        // Ctrl/⌘+S saves the encounter instead of saving the web page.
        event.preventDefault();
        if (editable && !event.repeat && !overlayOpen()) run("save");
        return;
      }
      if (event.key === "Escape") {
        // Leave a Combat field so single-key shortcuts work again.
        const target = event.target;
        if (
          isTextEntry(target) &&
          target instanceof HTMLElement &&
          !target.closest('[role="dialog"], [role="alertdialog"]')
        )
          target.blur();
        return;
      }
      if (modifier || event.altKey) return;
      if (
        isTextEntry(event.target) ||
        insidePanel(event.target) ||
        overlayOpen()
      )
        return;
      const action = shortcutForKey(event);
      if (!action) return;
      const shortcut = COMBAT_SHORTCUTS.find((item) => item.action === action);
      if (!shortcut || (shortcut.editOnly && !editable)) return;
      if (event.repeat && !REPEATABLE.has(action)) {
        event.preventDefault();
        return;
      }
      event.preventDefault();
      run(action);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);
}
