"use client";

import type { ReactNode } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { COMBAT_SHORTCUTS } from "./combat-shortcuts";

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex min-w-6 items-center justify-center rounded border border-white/15 bg-white/5 px-1.5 py-0.5 font-mono text-xs text-stone-200">
      {children}
    </kbd>
  );
}

export function ShortcutHelp({
  open,
  onOpenChange,
  editable,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editable: boolean;
}) {
  const shortcuts = COMBAT_SHORTCUTS.filter(
    ({ editOnly }) => editable || !editOnly,
  );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="border-white/10 bg-[#151820] text-stone-100">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>
            Single keys work when you are not typing in a field. Press Esc to
            leave a field.
          </DialogDescription>
        </DialogHeader>
        <table className="w-full text-sm">
          <tbody>
            {shortcuts.map(({ action, keys, label }) => (
              <tr key={action} className="border-t border-white/5">
                <td className="py-1.5 pr-4 whitespace-nowrap">
                  <span className="flex items-center gap-1">
                    {keys.map((key, index) => (
                      <span key={key} className="flex items-center gap-1">
                        {index > 0 && (
                          <span className="text-xs text-stone-500">
                            {action === "undo-hp" || action === "save"
                              ? "+"
                              : "or"}
                          </span>
                        )}
                        <Kbd>{key}</Kbd>
                      </span>
                    ))}
                  </span>
                </td>
                <td className="py-1.5 text-stone-300">{label}</td>
              </tr>
            ))}
            <tr className="border-t border-white/5">
              <td className="py-1.5 pr-4 whitespace-nowrap">
                <Kbd>/</Kbd>
              </td>
              <td className="py-1.5 text-stone-300">
                Look up a spell, item or condition (works on every screen)
              </td>
            </tr>
          </tbody>
        </table>
        {editable && (
          <p className="text-xs text-stone-400">
            In the HP amount field, Enter applies damage (or healing after{" "}
            <Kbd>H</Kbd>) and Shift+Enter does the opposite. Reset rounds, Clear
            monsters and Clear combat have no shortcut on purpose.
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
