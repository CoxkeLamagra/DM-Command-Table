"use client";

import { Download, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  backupDownloadUrl,
  createBackup,
  deleteBackup,
  deleteBackups,
  listBackups,
} from "../shared/api";
import type { BackupState, BackupSummary } from "@/domain/backups";

function size(bytes: number) {
  return bytes >= 1024 ** 3
    ? `${(bytes / 1024 ** 3).toFixed(2)} GiB`
    : `${(bytes / 1024 ** 2).toFixed(1)} MiB`;
}

function created(backup: BackupSummary) {
  const date = new Date(backup.createdAt);
  return Number.isNaN(date.getTime()) ? backup.name : date.toLocaleString();
}

export function BackupPanel() {
  const [state, setState] = useState<BackupState | null>(null);
  const [message, setMessage] = useState("");
  const [starting, setStarting] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);
  // Set when this page started the backup, so only it announces the result.
  const waiting = useRef(false);

  function load() {
    listBackups()
      .then((value) => {
        setState(value);
        setMessage("");
        if (waiting.current && !value.creating) {
          waiting.current = false;
          if (value.last?.status === "succeeded")
            toast.success("Backup created and verified");
          else if (value.last?.status === "failed")
            toast.error(value.last.error);
        }
      })
      .catch((error: unknown) =>
        setMessage(
          error instanceof Error ? error.message : "Could not read backups.",
        ),
      );
  }

  useEffect(load, []);
  // Poll while a backup runs; the server keeps answering meanwhile.
  useEffect(() => {
    if (!state?.creating) return;
    const timer = setTimeout(load, 2000);
    return () => clearTimeout(timer);
  }, [state]);

  async function create() {
    setStarting(true);
    try {
      waiting.current = true;
      setState(await createBackup());
      setMessage("");
    } catch (error) {
      waiting.current = false;
      toast.error(
        error instanceof Error ? error.message : "The backup failed.",
      );
    } finally {
      setStarting(false);
    }
  }

  async function remove(backup: BackupSummary) {
    if (
      !confirm(
        `Delete the backup from ${created(backup)}? This cannot be undone.`,
      )
    )
      return;
    setDeleting(backup.name);
    try {
      setState(await deleteBackup(backup.name));
      toast.success("Backup deleted");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not delete the backup.",
      );
    } finally {
      setDeleting(null);
    }
  }

  async function removeSelected(chosen: BackupSummary[]) {
    const count = chosen.length;
    const what = count === 1 ? "1 backup" : `${count} backups`;
    if (!confirm(`Delete ${what}? This cannot be undone.`)) return;
    setBulkDeleting(true);
    try {
      setState(await deleteBackups(chosen.map((backup) => backup.name)));
      setSelected(new Set());
      toast.success(
        count === 1 ? "Backup deleted" : `${count} backups deleted`,
      );
    } catch (error) {
      // Nothing was deleted; reload in case another tab changed the list.
      load();
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not delete the backups.",
      );
    } finally {
      setBulkDeleting(false);
    }
  }

  const busy = starting || Boolean(state?.creating);
  const backups = state?.backups ?? [];
  // Only backups still listed count, so a backup removed meanwhile (by the
  // retention of a new backup, or another tab) is never sent for deletion.
  const chosen = backups.filter((backup) => selected.has(backup.name));
  const allSelected = backups.length > 0 && chosen.length === backups.length;
  function toggle(name: string, checked: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(name);
      else next.delete(name);
      return next;
    });
  }
  return (
    <section
      aria-labelledby="backups-heading"
      className="rounded-xl border border-white/10 bg-[#13161d] p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            id="backups-heading"
            className="font-serif text-xl text-stone-100"
          >
            Backups
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-stone-400">
            Each backup is a verified copy of the database and every screenshot.
            Download one to keep a copy off the server; the download is a
            .tar.gz archive with the backup folder inside.
          </p>
        </div>
        <Button disabled={!state || busy} onClick={create}>
          <Plus /> {busy ? "Creating backup…" : "Create backup"}
        </Button>
      </div>
      {!state && !message && (
        <p className="mt-3 text-sm text-stone-400">Reading backups…</p>
      )}
      {message && (
        <p className="mt-3 text-sm text-amber-200" role="status">
          {message}
        </p>
      )}
      {busy && (
        <p className="mt-3 text-sm text-stone-400" role="status">
          Copying and verifying the database and screenshots. The application
          keeps working meanwhile.
        </p>
      )}
      {!busy && state?.last?.status === "failed" && (
        <p className="mt-3 text-sm text-red-300" role="status">
          The last backup started here failed: {state.last.error}
        </p>
      )}
      {state && state.backups.length === 0 && (
        <p className="mt-4 text-sm text-stone-400">No backups yet.</p>
      )}
      {state && state.backups.length > 0 && (
        <div className="mt-4 flex min-h-9 flex-wrap items-center justify-between gap-3 px-3 text-sm">
          <label className="flex cursor-pointer items-center gap-3 text-stone-300">
            <Checkbox
              aria-label="Select all backups"
              checked={
                allSelected ? true : chosen.length > 0 ? "indeterminate" : false
              }
              disabled={bulkDeleting}
              onCheckedChange={(checked) =>
                setSelected(
                  checked === true
                    ? new Set(backups.map((backup) => backup.name))
                    : new Set(),
                )
              }
            />
            {chosen.length > 0
              ? `${chosen.length} of ${backups.length} selected`
              : "Select all"}
          </label>
          {chosen.length > 0 && (
            <Button
              variant="ghost-destructive"
              size="sm"
              disabled={bulkDeleting}
              onClick={() => removeSelected(chosen)}
            >
              <Trash2 />{" "}
              {bulkDeleting
                ? "Deleting…"
                : `Delete selected (${chosen.length})`}
            </Button>
          )}
        </div>
      )}
      {state && state.backups.length > 0 && (
        <ul
          aria-label="Backups"
          className="mt-2 divide-y divide-white/10 overflow-hidden rounded border border-white/10"
        >
          {state.backups.map((backup) => (
            <li
              key={backup.name}
              className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm"
            >
              <label className="flex min-w-0 cursor-pointer items-center gap-3">
                <Checkbox
                  aria-label={`Select backup from ${created(backup)}`}
                  checked={selected.has(backup.name)}
                  disabled={bulkDeleting}
                  onCheckedChange={(checked) =>
                    toggle(backup.name, checked === true)
                  }
                />
                <span>
                  <span className="block font-medium text-stone-100">
                    {created(backup)}
                  </span>
                  <span className="block text-xs text-stone-400">
                    {size(backup.sizeBytes)} · {backup.screenshotCount}{" "}
                    {backup.screenshotCount === 1
                      ? "screenshot"
                      : "screenshots"}
                  </span>
                </span>
              </label>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" asChild>
                  <a href={backupDownloadUrl(backup.name)} download>
                    <Download /> Download
                  </a>
                </Button>
                <Button
                  variant="ghost-destructive"
                  size="sm"
                  disabled={deleting === backup.name || bulkDeleting}
                  aria-label={`Delete backup from ${created(backup)}`}
                  onClick={() => remove(backup)}
                >
                  <Trash2 /> Delete
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {state && (
        <p className="mt-4 border-t border-white/10 pt-4 text-xs text-stone-500">
          Stored in <code className="break-all">{state.directory}</code>.{" "}
          {state.keep
            ? `Every new backup, daily or created here, keeps the newest ${state.keep} and removes older ones.`
            : "Old backups are never removed automatically."}{" "}
          Backups on the server alone do not protect against losing the server.
        </p>
      )}
    </section>
  );
}
