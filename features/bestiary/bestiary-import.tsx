"use client";

import { useEffect, useRef, useState } from "react";
import { attachMonsterToken } from "@/domain/monster-stat-block";
import { uploadScreenshot } from "@/features/shared/api/media";
import { catalogueTokenUrl } from "@/domain/catalogue-url";
import { downloadMonsterToken, localCatalogueTokenUrl } from "./monster-token";
import { MonsterStatBlock } from "./monster-stat-block";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  convertCatalogueMonster,
  getMonsterSummary,
  type FiveEToolsMonster,
} from "@/domain/fiveetools";
import { catalogueIdentity } from "@/domain/fiveetools-catalogue";
import {
  loadServerCatalogueStatus,
  searchServerCatalogue,
} from "./server-catalogue";
import {
  loadRemoteCatalogue,
  searchRemoteCatalogue,
  type RemoteMonsterRef,
} from "./remote-catalogue";
import { importMonster, updateMonster, getMonster } from "../shared/api";
import type { MonsterSummary } from "@/domain/types";
type CatalogueSource = "local" | "remote";
const key = catalogueIdentity;
export function BestiaryImport({
  campaignId,
  monsters,
  complete,
}: {
  campaignId: string;
  monsters: MonsterSummary[];
  complete: (items: MonsterSummary[]) => void;
}) {
  const [open, setOpen] = useState(false);
  // Which catalogue the person chose; the local copy is the default.
  const [source, setSource] = useState<CatalogueSource>("local");
  const [localStatus, setLocalStatus] = useState<
    "checking" | "available" | "unavailable"
  >("checking");
  const [localCount, setLocalCount] = useState(0);
  const [remoteCatalogue, setRemoteCatalogue] = useState<RemoteMonsterRef[]>(
    [],
  );
  const [results, setResults] = useState<FiveEToolsMonster[]>([]);
  // Where the visible results came from (local results can fall back to remote).
  const [resultOrigin, setResultOrigin] = useState<CatalogueSource>("local");
  const [connecting, setConnecting] = useState(false);
  const [searching, setSearching] = useState(false);
  const [remoteError, setRemoteError] = useState("");
  const connection = useRef<AbortController | null>(null);
  const remoteLoad = useRef<Promise<RemoteMonsterRef[]> | null>(null);
  const [origins, setOrigins] = useState(
    () => new Map<string, CatalogueSource>(),
  );
  const cache = useRef(new Map<string, FiveEToolsMonster[]>());
  const [query, setQuery] = useState("");
  const [previewKey, setPreviewKey] = useState<string | null>(null);
  const [selected, setSelected] = useState<FiveEToolsMonster[]>([]);
  const [importing, setImporting] = useState(false);
  const useLocal = source === "local" && localStatus !== "unavailable";

  /** Connect to dnd5e.lamagra.link once per opening, only when it is needed. */
  function ensureRemote(): Promise<RemoteMonsterRef[]> {
    if (remoteLoad.current) return remoteLoad.current;
    const controller = connection.current ?? new AbortController();
    connection.current = controller;
    setConnecting(true);
    setRemoteError("");
    const loading = loadRemoteCatalogue(controller.signal)
      .then((catalogue) => {
        if (!controller.signal.aborted) setRemoteCatalogue(catalogue);
        return catalogue;
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          remoteLoad.current = null;
          setRemoteError(
            error instanceof Error
              ? error.message
              : "Remote catalogue could not be loaded.",
          );
        }
        throw error;
      })
      .finally(() => {
        if (!controller.signal.aborted) setConnecting(false);
      });
    remoteLoad.current = loading;
    return loading;
  }

  useEffect(() => {
    if (open && !useLocal && localStatus !== "checking")
      void ensureRemote().catch(() => undefined);
  }, [open, useLocal, localStatus]);

  useEffect(() => {
    if (!open || localStatus === "checking") return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setSearching(false);
      setResults([]);
      if (query.trim().length < 2) return;
      setSearching(true);
      setRemoteError("");
      const searchRemote = async () => {
        const catalogue = await ensureRemote();
        return searchRemoteCatalogue(
          query,
          catalogue,
          cache.current,
          controller.signal,
        );
      };
      void (async () => {
        let origin: CatalogueSource = "remote";
        let items: FiveEToolsMonster[] = [];
        if (useLocal) {
          const local = await searchServerCatalogue(query, controller.signal);
          if (!local.available) setLocalStatus("unavailable");
          items = local.monsters;
          origin = "local";
        }
        // Fall back to dnd5e.lamagra.link when the local copy has no match.
        if (!items.length) {
          items = await searchRemote();
          origin = "remote";
        }
        return { items, origin };
      })()
        .then(({ items, origin }) => {
          if (controller.signal.aborted) return;
          setOrigins((current) => {
            const next = new Map(current);
            for (const item of items) next.set(key(item), origin);
            return next;
          });
          setResultOrigin(origin);
          setResults(items);
        })
        .catch((error) => {
          if (!controller.signal.aborted)
            setRemoteError(
              error instanceof Error ? error.message : "Search failed.",
            );
        })
        .finally(() => {
          if (!controller.signal.aborted) setSearching(false);
        });
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, useLocal, localStatus, query]);
  useEffect(() => () => connection.current?.abort(), []);
  async function connect() {
    connection.current?.abort();
    const controller = new AbortController();
    connection.current = controller;
    remoteLoad.current = null;
    setSelected([]);
    setResults([]);
    setQuery("");
    setRemoteCatalogue([]);
    setConnecting(false);
    setRemoteError("");
    setLocalStatus("checking");
    try {
      const status = await loadServerCatalogueStatus(controller.signal);
      if (controller.signal.aborted) return;
      setLocalCount(status.monsters);
      setLocalStatus(status.available ? "available" : "unavailable");
    } catch {
      if (!controller.signal.aborted) setLocalStatus("unavailable");
    }
  }
  const tokenUrl = (item: FiveEToolsMonster) =>
    origins.get(key(item)) === "local"
      ? localCatalogueTokenUrl(item)
      : catalogueTokenUrl(item);
  async function run() {
    if (importing) return;
    setImporting(true);
    const next = [...monsters];
    let added = 0,
      replaced = 0,
      discarded = 0;
    for (const remote of selected) {
      const converted = convertCatalogueMonster(remote, () =>
        crypto.randomUUID(),
      );
      const input = {
        name: converted.name,
        type: converted.type,
        challengeRating: converted.cr,
        armorClass: converted.ac,
        hitPoints: converted.hp,
        speed: converted.speed,
        abilityScores: converted.abilityScores,
        stats: converted.stats,
        token: "",
        abilities: converted.abilities,
        spells: converted.spells,
        notes: "",
        spellSlots: converted.slots,
        source: converted.source ?? null,
        favorite: false,
      };
      const index = next.findIndex(
        (item) =>
          `${item.name}::${item.source ?? ""}`.toLowerCase() === key(remote),
      );
      try {
        // Ask about replacement before fetching/uploading media.
        if (
          index >= 0 &&
          !window.confirm(
            `${remote.name} (${remote.source}) already exists. Replace the existing entry? Select Cancel to discard this import.`,
          )
        ) {
          discarded++;
          continue;
        }
        const url = tokenUrl(remote);
        const token = url ? await downloadMonsterToken(url) : null;
        if (token) {
          try {
            const localUrl = await uploadScreenshot(
              new File([token], `${remote.name}.webp`, { type: token.type }),
              true,
            );
            input.token = attachMonsterToken("", localUrl);
          } catch {
            toast.warning(
              `Imported ${remote.name} without its token: local image storage is unavailable.`,
            );
          }
        } else if (url)
          toast.warning(
            `Token unavailable for ${remote.name}; importing its stat block.`,
          );
        const existing =
          index >= 0 ? await getMonster(campaignId, next[index].id) : null;
        if (existing && !input.token) input.token = existing.token ?? "";
        if (index < 0) {
          next.push(await importMonster(campaignId, input));
          added++;
        } else {
          if (!existing) throw new Error("Monster not found.");
          next[index] = await updateMonster(
            campaignId,
            {
              ...existing,
              ...input,
              notes: existing.notes,
            },
            true,
          );
          replaced++;
        }
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : `Could not import ${remote.name}`,
        );
      }
    }
    setImporting(false);
    complete(next);
    setOpen(false);
    setSelected([]);
    setQuery("");
    toast.success(
      `Import complete: ${added} added, ${replaced} replaced, ${discarded} discarded`,
    );
  }
  const all =
    results.length > 0 &&
    results.every((item) => selected.some((entry) => key(entry) === key(item)));
  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          setOpen(true);
          void connect();
        }}
      >
        <Download /> Import monsters
      </Button>
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (!value) {
            connection.current?.abort();
            setConnecting(false);
          }
          if (value) void connect();
          setOpen(value);
        }}
      >
        <DialogContent className="max-h-[88vh] overflow-y-auto border-white/10 bg-[#151820] text-stone-100 sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Import monsters</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <fieldset className="flex flex-wrap items-center gap-2 text-sm">
              <legend className="mb-1 w-full text-xs text-stone-400">
                Import source
              </legend>
              {(
                [
                  ["local", "Local 5etools copy"],
                  ["remote", "dnd5e.lamagra.link"],
                ] as const
              ).map(([value, label]) => (
                <label
                  key={value}
                  className={`flex cursor-pointer items-center gap-2 rounded border px-3 py-1.5 ${
                    source === value
                      ? "border-amber-300/60 bg-amber-300/10 text-amber-100"
                      : "border-white/10 text-stone-300"
                  }`}
                >
                  <input
                    type="radio"
                    name="bestiary-import-source"
                    value={value}
                    checked={source === value}
                    onChange={() => {
                      setSource(value);
                      setSelected([]);
                      setResults([]);
                      setRemoteError("");
                    }}
                    className="accent-amber-300"
                  />
                  {label}
                </label>
              ))}
            </fieldset>
            <p role="status" className="text-xs text-stone-400">
              {source === "local" && localStatus === "checking"
                ? "Checking the local 5etools copy…"
                : useLocal
                  ? `Local 5etools copy · ${localCount} monsters indexed`
                  : connecting
                    ? "Connecting to remote catalogue…"
                    : remoteCatalogue.length > 0
                      ? `Catalogue connected · ${remoteCatalogue.length} monsters indexed`
                      : "Remote catalogue unavailable"}
            </p>
            <p className="text-xs text-stone-400">
              {source === "local"
                ? localStatus === "unavailable"
                  ? "This server has no local 5etools copy, so searches use dnd5e.lamagra.link from your browser instead."
                  : "Searches the 5etools copy stored on this server. When it has no match, the search falls back to dnd5e.lamagra.link from your browser."
                : "Searches contact dnd5e.lamagra.link from your browser."}{" "}
              Only selected monsters are copied to this server. Account and
              campaign data are not sent.
            </p>
            {source === "local" &&
              useLocal &&
              resultOrigin === "remote" &&
              results.length > 0 && (
                <p role="status" className="text-xs text-amber-200">
                  No local match; showing results from dnd5e.lamagra.link.
                </p>
              )}
            {searching && (
              <p role="status" className="text-sm">
                Searching…
              </p>
            )}
            {remoteError && (
              <p role="alert" className="text-sm text-red-300">
                {remoteError} Close and reopen this window to retry.
              </p>
            )}
          </div>
          <Input
            autoFocus
            placeholder="Type at least two characters…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {results.length > 0 && (
            <>
              <label className="flex items-center gap-2 rounded border border-white/10 p-3">
                <Checkbox
                  checked={all}
                  onCheckedChange={(checked) => {
                    const visible = new Set(results.map(key));
                    setSelected((current) =>
                      checked
                        ? [
                            ...current,
                            ...results.filter(
                              (item) =>
                                !current.some(
                                  (entry) => key(entry) === key(item),
                                ),
                            ),
                          ]
                        : current.filter((item) => !visible.has(key(item))),
                    );
                  }}
                />
                Select all visible{" "}
                <span className="ml-auto text-xs text-stone-500">
                  {selected.length} selected
                </span>
              </label>
              <Button onClick={run} disabled={!selected.length || importing}>
                <Download /> Import selected ({selected.length})
              </Button>
            </>
          )}
          <div className="space-y-1">
            {results.map((item) => {
              const summary = getMonsterSummary(item);
              const checked = selected.some(
                (entry) => key(entry) === key(item),
              );
              return (
                <div key={key(item)}>
                  <label className="flex cursor-pointer items-center gap-3 rounded border border-white/10 p-3">
                    <Checkbox
                      aria-label={`Select ${item.name}`}
                      checked={checked}
                      onCheckedChange={() =>
                        setSelected((current) =>
                          checked
                            ? current.filter(
                                (entry) => key(entry) !== key(item),
                              )
                            : [...current, item],
                        )
                      }
                    />
                    <span className="flex-1">{item.name}</span>
                    <span className="text-xs text-stone-500">
                      {item.source} · CR {summary.cr} · {summary.type} · AC{" "}
                      {summary.ac} · HP {summary.hp}
                    </span>
                  </label>
                  <details
                    className="px-3 py-2"
                    open={previewKey === key(item)}
                    onToggle={(event) => {
                      const opened = event.currentTarget.open;
                      setPreviewKey((current) =>
                        opened
                          ? key(item)
                          : current === key(item)
                            ? null
                            : current,
                      );
                    }}
                  >
                    <summary className="cursor-pointer text-xs text-amber-200">
                      View stat block for {item.name}
                    </summary>
                    {previewKey === key(item) && (
                      <MonsterStatBlock
                        previewTokenUrl={tokenUrl(item)}
                        monster={(() => {
                          const value = convertCatalogueMonster(
                            item,
                            () => "preview",
                          );
                          return {
                            name: value.name,
                            type: value.type,
                            challengeRating: value.cr,
                            armorClass: value.ac,
                            hitPoints: value.hp,
                            speed: value.speed,
                            abilityScores: value.abilityScores,
                            stats: value.stats,
                            abilities: value.abilities,
                            spells: value.spells,
                            notes: value.notes,
                            source: value.source ?? "",
                            spellSlots: value.slots,
                          };
                        })()}
                      />
                    )}
                  </details>
                </div>
              );
            })}
          </div>
          {importing && <p className="text-sm text-stone-500">Importing…</p>}
        </DialogContent>
      </Dialog>
    </>
  );
}
