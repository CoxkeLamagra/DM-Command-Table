"use client";

import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { SessionTemplate } from "@/domain/types";

/** Saved session templates: pick one to start a session, or delete it. */
export function SessionTemplatesDialog({
  open,
  onOpenChange,
  templates,
  onApply,
  onDelete,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  templates: SessionTemplate[];
  onApply: (template: SessionTemplate) => void;
  onDelete: (template: SessionTemplate) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="border-white/10 bg-[#151820] text-stone-100">
        <DialogHeader>
          <DialogTitle>Session templates</DialogTitle>
        </DialogHeader>
        <div className="space-y-2">
          {templates.map((template) => (
            <div
              key={template.id}
              className="flex items-center gap-2 rounded-lg border border-white/10 p-3"
            >
              <button
                className="min-w-0 flex-1 truncate text-left hover:text-amber-200"
                onClick={() => onApply(template)}
              >
                {template.name}
              </button>
              <Button
                size="icon-sm"
                variant="ghost"
                onClick={() => onDelete(template)}
              >
                <Trash2 />
              </Button>
            </div>
          ))}
          {!templates.length && (
            <p className="text-sm text-stone-400">No templates saved yet.</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
