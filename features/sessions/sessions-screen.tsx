"use client";
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ChevronsUpDown, FilePlus, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { Session, SessionTemplate, StoryBeat } from "@/domain/types";
import type { EncounterDraftController } from "@/features/encounters/drafts";
import { richTextToPlainText } from "@/features/rich-text/rich-text";
import {
  createSession,
  deleteSession,
  deleteSessionTemplate,
  listSessions,
  listSessionTemplates,
  listStory,
  saveSessionPreparation,
  saveSessionTemplate,
} from "@/features/shared/api";
import {
  DraftAccount,
  useDraftRecovery,
} from "@/features/shared/draft-recovery";
import { reconcileSaved } from "@/features/shared/draft-state";
import { Empty, Section } from "@/features/shared/record-section";
import { createRecordSearch } from "@/features/shared/search";
import { useUnsavedChanges } from "@/features/shared/unsaved-changes";
import { useRecordFocus } from "@/features/shared/use-record-focus";
import { SessionCard } from "./session-card";
import {
  applySessionDrafts,
  blankSession,
  checkSessionDrafts,
  hasPreparedDraft,
  linkedStories,
  playTarget,
  sessionFromTemplate,
  settingId,
  templateContent,
  toggleId,
  unlinkSession,
  withId,
  withoutId,
} from "./session-state";
import { SessionTemplatesDialog } from "./session-templates-dialog";

const searchSessions = createRecordSearch<Session>(
  (item) => `${item.title} ${item.date} ${richTextToPlainText(item.notes)}`,
);

export function SessionsScreen({
  campaignId,
  editable,
  initialOpenId,
  onOpenStory,
  onOpenCombat,
}: {
  campaignId: string;
  editable: boolean;
  initialOpenId?: string;
  onOpenStory: (id: string) => void;
  onOpenCombat: () => void;
}) {
  const [playId, setPlayId] = useState<string | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [story, setStory] = useState<StoryBeat[]>([]);
  const [expanded, setExpanded] = useState<Set<string>>(
    () => new Set(initialOpenId ? [initialOpenId] : []),
  );
  const [visited, setVisited] = useState<Set<string>>(
    () => new Set(initialOpenId ? [initialOpenId] : []),
  );
  const [dirty, setDirty] = useState<Set<string>>(() => new Set());
  const [encounterDirty, setEncounterDirty] = useState<Set<string>>(
    () => new Set(),
  );
  const [encounterCounts, setEncounterCounts] = useState<
    Record<string, number>
  >({});
  const updateEncounterCount = useCallback((id: string, count: number) => {
    setEncounterCounts((current) =>
      current[id] === count ? current : { ...current, [id]: count },
    );
  }, []);
  const [savingSession, setSavingSession] = useState<string | null>(null);
  const markEncounterDirty = useCallback((id: string, value: boolean) => {
    setEncounterDirty((current) => settingId(current, id, value));
  }, []);
  useUnsavedChanges(dirty.size > 0 || encounterDirty.size > 0);
  const sessionsRef = useRef(sessions);
  useEffect(() => {
    sessionsRef.current = sessions;
  }, [sessions]);
  const [loaded, setLoaded] = useState(false);
  const userId = useContext(DraftAccount);
  const recovery = useDraftRecovery({
    campaignId,
    scope: "sessions",
    value: sessions.filter(({ id }) => dirty.has(id)),
    dirty: dirty.size > 0,
    ready: loaded && editable,
    restore: (restored) => {
      const values = checkSessionDrafts(restored, sessions);
      setSessions((all) => applySessionDrafts(all, values));
      const ids = values.map(({ id }) => id);
      setDirty(new Set(ids));
      setExpanded(new Set(ids));
      setVisited((all) => new Set([...all, ...ids]));
    },
  });
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [templates, setTemplates] = useState<SessionTemplate[]>([]);
  const encounterSavers = useRef(new Map<string, EncounterDraftController>());

  useEffect(() => {
    let live = true;
    void Promise.all([listSessions(campaignId), listStory(campaignId)])
      .then(([nextSessions, nextStory]) => {
        if (live) {
          setSessions(nextSessions);
          setLoaded(true);
          const recoverable = nextSessions
            .filter(({ id }) =>
              hasPreparedDraft(() => localStorage, userId, campaignId, id),
            )
            .map(({ id }) => id);
          if (recoverable.length) {
            setExpanded(new Set(recoverable));
            setVisited((all) => new Set([...all, ...recoverable]));
          }
          setStory(nextStory);
        }
      })
      .catch(report);
    return () => {
      live = false;
    };
  }, [campaignId, userId]);
  useRecordFocus(
    initialOpenId ? `session-${initialOpenId}` : undefined,
    sessions.some(({ id }) => id === initialOpenId),
  );
  function report(error: unknown) {
    toast.error(
      error instanceof Error ? error.message : "Session update failed.",
    );
  }
  const visible = useMemo(
    () => searchSessions(sessions, query),
    [query, sessions],
  );
  function patch(id: string, values: Partial<Session>) {
    setDirty((current) => withId(current, id));
    setSessions((all) =>
      all.map((item) => (item.id === id ? { ...item, ...values } : item)),
    );
  }
  async function add() {
    setBusy(true);
    try {
      const item = await createSession(
        campaignId,
        blankSession(sessions.length),
      );
      setSessions((all) => [item, ...all]);
      setExpanded(new Set([item.id]));
      setVisited((current) => withId(current, item.id));
    } catch (error) {
      report(error);
    } finally {
      setBusy(false);
    }
  }
  const registerEncounterSaver = useCallback(
    (sessionId: string, saver: EncounterDraftController) => {
      encounterSavers.current.set(sessionId, saver);
      return () => {
        if (encounterSavers.current.get(sessionId) === saver)
          encounterSavers.current.delete(sessionId);
      };
    },
    [],
  );
  async function save(item: Session) {
    setSavingSession(item.id);
    setBusy(true);
    try {
      const controller = encounterSavers.current.get(item.id);
      const submitted = controller?.snapshot() ?? [];
      const result = await saveSessionPreparation(campaignId, item, submitted);
      controller?.reconcile(submitted, result.encounters);
      const current = sessionsRef.current.find(({ id }) => id === item.id);
      setSessions((all) =>
        all.map((entry) =>
          entry.id === item.id
            ? reconcileSaved(entry, item, result.session)
            : entry,
        ),
      );
      if (current === item) setDirty((ids) => withoutId(ids, item.id));
      toast.success("Session and prepared encounters saved");
    } catch (error) {
      report(error);
    } finally {
      setSavingSession(null);
      setBusy(false);
    }
  }
  async function remove(item: Session) {
    if (!window.confirm(`Delete ${item.title}?`)) return;
    setBusy(true);
    try {
      await deleteSession(campaignId, item.id);
      markEncounterDirty(item.id, false);
      setSessions((all) => all.filter(({ id }) => id !== item.id));
      if (playId === item.id) setPlayId(null);
      setDirty((ids) => withoutId(ids, item.id));
      setStory((all) => unlinkSession(all, item.id));
    } catch (error) {
      report(error);
    } finally {
      setBusy(false);
    }
  }
  function toggle(id: string) {
    setVisited((current) => withId(current, id));
    setExpanded((current) => toggleId(current, id));
  }
  const allOpen =
    visible.length > 0 && visible.every(({ id }) => expanded.has(id));
  async function openTemplates() {
    setTemplatesOpen(true);
    try {
      setTemplates(await listSessionTemplates());
    } catch (error) {
      report(error);
    }
  }
  async function applyTemplate(template: SessionTemplate) {
    try {
      const item = await createSession(
        campaignId,
        sessionFromTemplate(template, sessions.length),
      );
      setSessions((all) => [item, ...all]);
      setExpanded(new Set([item.id]));
      setVisited((current) => withId(current, item.id));
      setTemplatesOpen(false);
    } catch (error) {
      report(error);
    }
  }
  async function saveTemplate(item: Session) {
    const name = window.prompt("Template name:", item.title)?.trim();
    if (!name) return;
    try {
      const template = await saveSessionTemplate(name, templateContent(item));
      setTemplates((all) => [template, ...all]);
      toast.success("Session template saved");
    } catch (error) {
      report(error);
    }
  }
  async function deleteTemplate(template: SessionTemplate) {
    try {
      await deleteSessionTemplate(template.id);
      setTemplates((all) => all.filter(({ id }) => id !== template.id));
    } catch (error) {
      report(error);
    }
  }
  function play(id: string) {
    setPlayId(id);
    setExpanded((all) => withId(all, id));
    setVisited((all) => withId(all, id));
  }

  return (
    <>
      {recovery.banner}
      <Section
        title={playId ? "Session play view" : "Sessions"}
        description={
          playId
            ? "Notes, encounters, story context and NPC references for the session you are running."
            : "Plan sessions, record outcomes, and prepare encounters."
        }
        query={query}
        setQuery={setQuery}
        actions={
          <>
            {playId ? (
              <>
                <select
                  aria-label="Playing session"
                  className="h-9 max-w-64 rounded-md border border-white/10 bg-[#151820] px-3 text-sm"
                  value={playId}
                  onChange={(event) => play(event.target.value)}
                >
                  {sessions.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title}
                    </option>
                  ))}
                </select>
                <Button variant="outline" onClick={() => setPlayId(null)}>
                  Back to preparation
                </Button>
              </>
            ) : (
              <Button
                variant="outline"
                disabled={!sessions.length}
                onClick={() => {
                  const id = playTarget(sessions, initialOpenId);
                  if (id) {
                    play(id);
                    setQuery("");
                  }
                }}
              >
                Session play view
              </Button>
            )}
            <Button
              variant="outline"
              onClick={() => {
                setVisited(
                  (current) =>
                    new Set([...current, ...visible.map(({ id }) => id)]),
                );
                setExpanded(
                  allOpen ? new Set() : new Set(visible.map(({ id }) => id)),
                );
              }}
            >
              <ChevronsUpDown /> {allOpen ? "Collapse all" : "Expand all"}
            </Button>
            {editable && (
              <Button variant="outline" onClick={openTemplates}>
                <FilePlus /> Templates
              </Button>
            )}
            {editable && (
              <Button onClick={add} disabled={busy}>
                <Plus /> Session
              </Button>
            )}
          </>
        }
      >
        {sessions.map((item) => (
          <SessionCard
            key={item.id}
            campaignId={campaignId}
            item={item}
            hidden={
              playId
                ? playId !== item.id
                : !visible.some(({ id }) => id === item.id)
            }
            open={playId === item.id || expanded.has(item.id)}
            rendered={visited.has(item.id)}
            playing={playId === item.id}
            linked={linkedStories(story, item.id)}
            editable={editable}
            busy={busy}
            notesUnsaved={dirty.has(item.id)}
            encountersUnsaved={encounterDirty.has(item.id)}
            saving={savingSession === item.id}
            encounterCount={encounterCounts[item.id] ?? 0}
            initialTab={
              hasPreparedDraft(() => localStorage, userId, campaignId, item.id)
                ? "encounters"
                : "notes"
            }
            onToggle={() => toggle(item.id)}
            onPatch={(values) => patch(item.id, values)}
            onOpenStory={onOpenStory}
            onOpenCombat={onOpenCombat}
            registerSave={registerEncounterSaver}
            onEncounterDirtyChange={markEncounterDirty}
            onEncounterCountChange={updateEncounterCount}
            onSaveTemplate={() => saveTemplate(item)}
            onDelete={() => remove(item)}
            onSave={() => save(item)}
          />
        ))}
        {!visible.length &&
          (sessions.length ? (
            <Empty>No sessions match this search.</Empty>
          ) : (
            <Empty
              action={
                editable && (
                  <Button onClick={add} disabled={busy}>
                    <Plus /> Plan your first session
                  </Button>
                )
              }
            >
              No sessions yet.
            </Empty>
          ))}
      </Section>
      <SessionTemplatesDialog
        open={templatesOpen}
        onOpenChange={setTemplatesOpen}
        templates={templates}
        onApply={applyTemplate}
        onDelete={deleteTemplate}
      />
    </>
  );
}
