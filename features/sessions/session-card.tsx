"use client";

import {
  ChevronDown,
  ChevronRight,
  FilePlus,
  Save,
  Trash2,
} from "lucide-react";
import { Tabs } from "radix-ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { EncounterDraftController } from "@/features/encounters/drafts";
import { PreparedEncounters } from "@/features/encounters/prepared-encounters";
import {
  RichTextContent,
  RichTextEditor,
} from "@/features/rich-text/rich-text";
import { uploadScreenshot } from "@/features/shared/api";
import { StatusBadge, StatusSelect } from "@/features/shared/progress-status";
import { sessionTabClass } from "@/features/shared/record-section";
import { SaveStatus } from "@/features/shared/save-status";
import type { Session, StoryBeat } from "@/domain/types";
import { SessionRoster } from "./session-roster";

/**
 * One session on the Sessions screen: a header that opens and closes it, and
 * its notes, prepared encounters and linked stories. In the play view the
 * three sit side by side with the campaign roster.
 */
export function SessionCard({
  campaignId,
  item,
  hidden,
  open,
  rendered,
  playing,
  linked,
  editable,
  busy,
  notesUnsaved,
  encountersUnsaved,
  saving,
  encounterCount,
  initialTab,
  onToggle,
  onPatch,
  onOpenStory,
  onOpenCombat,
  registerSave,
  onEncounterDirtyChange,
  onEncounterCountChange,
  onSaveTemplate,
  onDelete,
  onSave,
}: {
  campaignId: string;
  item: Session;
  hidden: boolean;
  open: boolean;
  /** Whether the body has been opened before; it then stays mounted. */
  rendered: boolean;
  playing: boolean;
  linked: StoryBeat[];
  editable: boolean;
  busy: boolean;
  notesUnsaved: boolean;
  encountersUnsaved: boolean;
  saving: boolean;
  encounterCount: number;
  initialTab: "notes" | "encounters";
  onToggle: () => void;
  onPatch: (values: Partial<Session>) => void;
  onOpenStory: (id: string) => void;
  onOpenCombat: () => void;
  registerSave: (
    sessionId: string,
    saver: EncounterDraftController,
  ) => () => void;
  onEncounterDirtyChange: (id: string, dirty: boolean) => void;
  onEncounterCountChange: (id: string, count: number) => void;
  onSaveTemplate: () => void;
  onDelete: () => void;
  onSave: () => void;
}) {
  const unsaved = notesUnsaved || encountersUnsaved;
  return (
    <article
      id={`session-${item.id}`}
      tabIndex={-1}
      hidden={hidden}
      className="rounded-xl border border-white/10 bg-[#13161d]"
    >
      <button
        type="button"
        className="record-row flex w-full items-center gap-3 p-4 text-left"
        aria-expanded={open}
        onClick={onToggle}
      >
        {open ? (
          <ChevronDown className="size-4" />
        ) : (
          <ChevronRight className="size-4" />
        )}
        <span className="min-w-0 flex-1 truncate font-medium">
          {item.title || "Untitled session"}
        </span>
        <span className="hidden text-xs text-stone-400 sm:block">
          {item.date}
        </span>
        {(open || unsaved || saving) && (
          <SaveStatus
            dirty={unsaved}
            saving={saving}
            label={`Session ${item.title}`}
          />
        )}
        <StatusBadge status={item.status} />
      </button>
      {rendered && (
        <div hidden={!open} className="border-t border-white/10 p-4 sm:p-5">
          <div className="grid gap-3 sm:grid-cols-[1fr_11rem_10rem]">
            <Input
              aria-label="Session title"
              value={item.title}
              disabled={!editable}
              onChange={(event) => onPatch({ title: event.target.value })}
            />
            <Input
              type="date"
              aria-label="Session date"
              value={item.date}
              disabled={!editable}
              onChange={(event) => onPatch({ date: event.target.value })}
            />
            <StatusSelect
              value={item.status}
              disabled={!editable}
              onChange={(status) => onPatch({ status })}
            />
          </div>
          <Tabs.Root
            defaultValue={initialTab}
            className={
              playing
                ? "mt-4 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
                : "mt-4"
            }
          >
            <Tabs.List
              aria-label={`Workspace for ${item.title}`}
              className={
                playing
                  ? "hidden"
                  : "flex flex-wrap gap-1 rounded-lg bg-black/20 p-1"
              }
            >
              <Tabs.Trigger value="notes" className={sessionTabClass}>
                Notes
              </Tabs.Trigger>
              <Tabs.Trigger value="encounters" className={sessionTabClass}>
                Encounters ({encounterCount}){encountersUnsaved ? " •" : ""}
              </Tabs.Trigger>
              <Tabs.Trigger value="stories" className={sessionTabClass}>
                Linked stories ({linked.length})
              </Tabs.Trigger>
            </Tabs.List>
            <Tabs.Content
              value="notes"
              forceMount
              className={
                playing
                  ? "rounded-lg border border-white/10 p-4 lg:col-start-1 lg:row-start-1"
                  : "mt-4 data-[state=inactive]:hidden"
              }
            >
              <div>
                {playing && <h3 className="mb-3 font-medium">Session notes</h3>}
                {editable ? (
                  <RichTextEditor
                    value={item.notes}
                    onChange={(notes) => onPatch({ notes })}
                    onPasteImage={uploadScreenshot}
                    placeholder="Session notes…"
                    className="min-h-48"
                  />
                ) : (
                  <RichTextContent value={item.notes} />
                )}
              </div>
            </Tabs.Content>
            <Tabs.Content
              value="stories"
              forceMount
              className={
                playing
                  ? "rounded-lg border border-white/10 p-4 lg:col-start-1 lg:row-start-2"
                  : "mt-4 data-[state=inactive]:hidden"
              }
            >
              {playing && <h3 className="mb-3 font-medium">Linked stories</h3>}
              <LinkedStories
                linked={linked}
                playing={playing}
                onOpenStory={onOpenStory}
              />
            </Tabs.Content>
            <Tabs.Content
              value="encounters"
              forceMount
              className={
                playing
                  ? "min-w-0 lg:col-start-2 lg:row-start-1 lg:row-span-3"
                  : "data-[state=inactive]:hidden"
              }
            >
              <PreparedEncounters
                campaignId={campaignId}
                sessionId={item.id}
                editable={editable}
                onOpenCombat={onOpenCombat}
                registerSave={registerSave}
                onDirtyChange={onEncounterDirtyChange}
                onCountChange={onEncounterCountChange}
                savingSession={saving}
              />
            </Tabs.Content>
            {playing && <SessionRoster campaignId={campaignId} />}
          </Tabs.Root>
          {editable && (
            <div className="sticky bottom-0 z-10 mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-white/10 bg-[#13161d]/95 py-3 backdrop-blur">
              <Button variant="ghost" onClick={onSaveTemplate}>
                <FilePlus /> Save template
              </Button>
              <Button
                variant="ghost-destructive"
                onClick={onDelete}
                disabled={busy}
              >
                <Trash2 /> Delete
              </Button>
              <Button onClick={onSave} disabled={busy}>
                <Save /> Save session &amp; encounters
              </Button>
            </div>
          )}
        </div>
      )}
    </article>
  );
}

function LinkedStories({
  linked,
  playing,
  onOpenStory,
}: {
  linked: StoryBeat[];
  playing: boolean;
  onOpenStory: (id: string) => void;
}) {
  if (!linked.length)
    return (
      <p className="text-sm text-stone-400">
        No stories linked to this session. Link a session from the Story
        workspace.
      </p>
    );
  return (
    <div className="mt-4 flex flex-wrap items-center gap-2">
      {linked.map((beat) => (
        <div
          key={beat.id}
          className={
            playing ? "w-full rounded border border-white/10 p-3" : "contents"
          }
        >
          <button
            className="rounded-full bg-violet-400/10 px-3 py-1 text-xs text-violet-300 hover:bg-violet-400/20"
            onClick={() => onOpenStory(beat.id)}
          >
            {beat.title} <StatusBadge status={beat.status} />
          </button>
          {playing && <RichTextContent value={beat.details} />}
        </div>
      ))}
    </div>
  );
}
