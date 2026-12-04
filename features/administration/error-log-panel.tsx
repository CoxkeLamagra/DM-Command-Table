"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { clearRecentErrors, getRecentErrors } from "../shared/api";
import type { RecentErrorEntry, RecentErrorsState } from "@/domain/logs";

/** Errors and warnings the server kept in memory since it last started. */
export function ErrorLogPanel() {
  const [state, setState] = useState<RecentErrorsState | null>(null);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setState(await getRecentErrors());
    } catch (error) {
      reportLoadError(error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    getRecentErrors()
      .then((value) => {
        if (active) setState(value);
      })
      .catch(reportLoadError);
    return () => {
      active = false;
    };
  }, []);

  async function clear() {
    if (!confirm("Clear the recent errors list? Journal entries are kept."))
      return;
    try {
      setState(await clearRecentErrors());
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not clear errors.",
      );
    }
  }

  return (
    <section className="rounded-xl border border-white/10 bg-[#13161d] p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-serif text-xl text-stone-100">Recent errors</h2>
          <p className="text-sm text-stone-500">
            The last 200 server errors and warnings since the server started
            {state ? ` (${formatTime(state.startedAt)})` : ""}. The full log is
            in the system journal:{" "}
            <code className="text-stone-400">
              journalctl -u dm-command-table
            </code>
            .
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={refresh} disabled={loading}>
            <RefreshCw className={loading ? "animate-spin" : undefined} />{" "}
            Refresh
          </Button>
          <Button
            variant="ghost"
            onClick={clear}
            disabled={!state?.errors.length}
          >
            <Trash2 /> Clear
          </Button>
        </div>
      </div>
      {!state ? (
        <p className="text-sm text-stone-500">Loading…</p>
      ) : state.errors.length === 0 ? (
        <p className="rounded border border-white/10 p-4 text-sm text-stone-400">
          No errors recorded since the server started.
        </p>
      ) : (
        <ul className="divide-y divide-white/10 overflow-hidden rounded border border-white/10">
          {state.errors.map((entry) => (
            <ErrorRow key={entry.id} entry={entry} />
          ))}
        </ul>
      )}
    </section>
  );
}

function ErrorRow({ entry }: { entry: RecentErrorEntry }) {
  const summary = entry.error?.message
    ? `${entry.message}: ${entry.error.message}`
    : entry.message;
  const extra = { ...entry.details };
  return (
    <li>
      <details className="group">
        <summary className="grid cursor-pointer gap-1 p-3 text-sm hover:bg-white/5 md:grid-cols-[11rem_4.5rem_1fr] md:items-baseline">
          <time className="text-xs text-stone-500" dateTime={entry.time}>
            {formatTime(entry.time)}
          </time>
          <span
            className={
              entry.level === "error"
                ? "text-xs font-semibold uppercase text-red-300"
                : "text-xs font-semibold uppercase text-amber-300"
            }
          >
            {entry.level}
          </span>
          <span className="min-w-0 break-words text-stone-200">
            {summary}
            {entry.path && (
              <span className="ml-2 text-xs text-stone-500">
                {entry.method} {entry.path}
                {entry.status ? ` → ${entry.status}` : ""}
              </span>
            )}
          </span>
        </summary>
        <div className="space-y-2 border-t border-white/5 bg-black/20 p-3 text-xs text-stone-400">
          <p>
            {entry.requestId && <>Request id: {entry.requestId} · </>}
            {entry.userId && <>Account: {entry.userId} · </>}
            {entry.error?.name ?? "No error object"}
          </p>
          {Object.keys(extra).length > 0 && (
            <pre className="overflow-x-auto whitespace-pre-wrap">
              {JSON.stringify(extra, null, 2)}
            </pre>
          )}
          {entry.error?.stack && (
            <pre className="max-h-80 overflow-auto whitespace-pre-wrap font-mono text-[11px] leading-4 text-stone-500">
              {entry.error.stack}
            </pre>
          )}
        </div>
      </details>
    </li>
  );
}

function reportLoadError(error: unknown) {
  toast.error(
    error instanceof Error ? error.message : "Could not load errors.",
  );
}

function formatTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}
