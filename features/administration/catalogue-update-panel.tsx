"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { getCatalogueUpdates, runCatalogueUpdate } from "../shared/api";
import type {
  CatalogueRepository,
  CatalogueUpdateState,
} from "@/domain/updates";

const names: Record<CatalogueRepository["id"], string> = {
  bestiary: "Bestiary data",
  tokens: "Monster tokens and maps",
};

const short = (commit: string | null) => (commit ? commit.slice(0, 10) : "—");

function describe(repository: CatalogueRepository) {
  switch (repository.status) {
    case "current":
      return "Up to date";
    case "available":
      return "Update available";
    case "updated":
      return "Updated";
    case "missing":
      return "Not installed";
    case "not-git":
      return "Not a Git checkout";
    default:
      return "Error";
  }
}

function tone(status: CatalogueRepository["status"]) {
  if (status === "available") return "text-amber-200";
  if (status === "current" || status === "updated") return "text-green-300";
  if (status === "error") return "text-red-300";
  return "text-stone-400";
}

export function CatalogueUpdatePanel() {
  const [state, setState] = useState<CatalogueUpdateState | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      clearTimeout(timer);
      try {
        const value = await getCatalogueUpdates();
        if (!active) return;
        setState(value);
        setMessage("");
        // Poll only while a job runs; buttons refresh on demand.
        if (value.job?.status === "running") timer = setTimeout(poll, 2000);
      } catch (error) {
        if (!active) return;
        setMessage(
          error instanceof Error
            ? error.message
            : "Unable to read the 5etools update status.",
        );
        timer = setTimeout(poll, 10000);
      }
    }
    refresh.current = poll;
    void poll();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);

  async function run(action: "check" | "update" | "maps") {
    if (
      action === "update" &&
      !confirm(
        "Download the latest 5etools bestiary data and tokens on the server? The application keeps running; new data is used from the next search.",
      )
    )
      return;
    if (
      action === "maps" &&
      !confirm(
        "Download all adventure maps to the server? This downloads about 2.5 GB and uses about 5 GB of disk space. The application keeps running.",
      )
    )
      return;
    setBusy(true);
    try {
      setState(await runCatalogueUpdate(action));
      setMessage("");
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not start the job.",
      );
    } finally {
      setBusy(false);
      void refresh.current();
    }
  }

  const job = state?.job;
  const running = job?.status === "running";
  const repositories = running
    ? job.repositories.length
      ? job.repositories
      : job.checked
    : (job?.checked ?? []);
  const updatable = repositories.some((item) => item.status === "available");
  const ready = Boolean(state?.available && state.supported);
  const images = repositories.find((item) => item.id === "tokens");
  // Offer the maps once a check found an image checkout without them.
  const mapsMissing =
    Boolean(images?.local) && images?.maps === false && !running;

  return (
    <section
      aria-labelledby="catalogue-updates-heading"
      className="mt-5 rounded-xl border border-white/10 bg-[#13161d] p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            id="catalogue-updates-heading"
            className="font-serif text-xl text-amber-200"
          >
            5etools bestiary, tokens and maps
          </h2>
          <p className="mt-1 text-sm text-stone-400">
            Check the server&apos;s local 5etools copy against GitHub and pull
            new monsters, tokens and adventure maps. The application keeps
            running.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={!ready || busy || running}
            onClick={() => run("check")}
          >
            {running && job?.mode === "check"
              ? "Checking…"
              : "Check for updates"}
          </Button>
          <Button
            disabled={!ready || busy || running || !updatable}
            onClick={() => run("update")}
          >
            {running && job?.mode === "update"
              ? "Updating…"
              : "Update bestiary and tokens"}
          </Button>
        </div>
      </div>
      {!state && !message && (
        <p className="mt-3 text-sm text-stone-400">Reading status…</p>
      )}
      {state && !state.available && (
        <p className="mt-3 text-sm text-stone-400">
          5etools updates use the Debian LXC update service. For Docker, update
          the mounted 5etools folder on the host.
        </p>
      )}
      {state?.available && !state.supported && (
        <p className="mt-3 text-sm text-amber-200">
          The installed update service is older than this release. Run{" "}
          <code>
            bash
            /opt/dm-command-table/current/deploy/debian-13/install-gui-updater
          </code>{" "}
          once as root to enable 5etools updates.
        </p>
      )}
      {message && (
        <p className="mt-3 text-sm text-amber-200" role="status">
          {message}
        </p>
      )}
      {repositories.length > 0 && (
        <ul className="mt-4 grid gap-2 text-sm md:grid-cols-2">
          {repositories.map((item) => (
            <li
              key={item.id}
              className="space-y-1 rounded border border-white/10 p-3"
            >
              <div className="flex justify-between gap-3">
                <span className="font-semibold">{names[item.id]}</span>
                <span className={tone(item.status)}>{describe(item)}</span>
              </div>
              {item.path && (
                <p className="break-all text-xs text-stone-400">{item.path}</p>
              )}
              {item.local && (
                <p className="text-xs text-stone-400">
                  {item.version ? `Version ${item.version} · ` : ""}
                  Installed {short(item.local)}
                  {item.localDate
                    ? ` (${new Date(item.localDate).toLocaleDateString()})`
                    : ""}
                  {item.status === "available"
                    ? ` · GitHub ${short(item.remote)}`
                    : ""}
                  {item.status === "updated" && item.previous
                    ? ` · was ${short(item.previous)}`
                    : ""}
                </p>
              )}
              {item.id === "tokens" && typeof item.maps === "boolean" && (
                <p className="text-xs text-stone-400">
                  {item.maps
                    ? "Adventure maps installed."
                    : "Adventure maps not installed."}
                </p>
              )}
              {item.message && (
                <p className="text-xs text-stone-300">{item.message}</p>
              )}
            </li>
          ))}
        </ul>
      )}
      {(mapsMissing || (running && job?.mode === "maps")) && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded border border-white/10 p-3 text-sm">
          <p className="max-w-xl text-stone-300">
            <strong>Adventure maps</strong> let <em>From adventure</em> put the
            maps in the session notes. Downloading them takes about 2.5 GB and
            about 5 GB of disk space; later updates keep them current.
            {state && !state.mapsSupported && (
              <>
                {" "}
                Run{" "}
                <code>
                  bash
                  /opt/dm-command-table/current/deploy/debian-13/install-gui-updater
                </code>{" "}
                once as root first.
              </>
            )}
          </p>
          <Button
            variant="outline"
            disabled={!ready || !state?.mapsSupported || busy || running}
            onClick={() => run("maps")}
          >
            {running && job?.mode === "maps"
              ? "Downloading maps…"
              : "Download adventure maps"}
          </Button>
        </div>
      )}
      {job && (
        <div className="mt-3 space-y-2">
          <p className="text-xs text-stone-400" role="status">
            {running
              ? job.mode === "maps"
                ? "Downloading the adventure maps… this can take a long time."
                : job.mode === "update"
                  ? "Updating… large token downloads can take several minutes."
                  : "Checking GitHub…"
              : `${job.mode === "maps" ? "Map download" : job.mode === "update" ? "Update" : "Check"} ${
                  job.status === "succeeded"
                    ? "finished"
                    : job.status === "interrupted"
                      ? "was interrupted"
                      : "failed"
                } ${new Date(job.finishedAt ?? job.startedAt).toLocaleString()}.`}
          </p>
          <details>
            <summary className="cursor-pointer text-sm text-amber-200">
              5etools log
            </summary>
            <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-all rounded bg-black/30 p-3 text-xs text-stone-300">
              {job.log || "Waiting for output…"}
            </pre>
          </details>
        </div>
      )}
    </section>
  );
}
