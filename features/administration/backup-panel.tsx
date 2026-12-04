"use client";

import { Download, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  backupDownloadUrl,
  createBackup,
  deleteBackup,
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

  const busy = starting || Boolean(state?.creating);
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
        <ul
          aria-label="Backups"
          className="mt-4 divide-y divide-white/10 overflow-hidden rounded border border-white/10"
        >
          {state.backups.map((backup) => (
            <li
              key={backup.name}
              className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm"
            >
              <div>
                <p className="font-medium text-stone-100">{created(backup)}</p>
                <p className="text-xs text-stone-400">
                  {size(backup.sizeBytes)} · {backup.screenshotCount}{" "}
                  {backup.screenshotCount === 1 ? "screenshot" : "screenshots"}
                </p>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" asChild>
                  <a href={backupDownloadUrl(backup.name)} download>
                    <Download /> Download
                  </a>
                </Button>
                <Button
                  variant="ghost-destructive"
                  size="sm"
                  disabled={deleting === backup.name}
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
