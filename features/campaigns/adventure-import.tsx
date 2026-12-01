"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, BookOpen, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { Campaign } from "@/domain/types";
import {
  ADVENTURE_MAP_BATCH,
  createAdventureCampaign,
  getAdventure,
  storeAdventureMaps,
  listAdventures,
  type AdventureChapterRole,
  type AdventurePreview,
  type AdventureSummary,
} from "../shared/api";

const roleLabels: Record<AdventureChapterRole, string> = {
  session: "Session",
  notes: "Campaign notes",
  skip: "Skip",
};

function levels(adventure: AdventureSummary): string {
  const { levelStart: start, levelEnd: end } = adventure;
  if (start === null && end === null) return "";
  return start !== null && end !== null && start !== end
    ? `Levels ${start}–${end}`
    : `Level ${start ?? end}`;
}

/** Accepts an id ("dde") or a 5etools link such as …/adventure.html#dde. */
function linkedId(query: string): string | null {
  const match = /adventure\.html#([a-z0-9-]+)/i.exec(query.trim());
  return match ? match[1]!.toLowerCase() : null;
}

/**
 * New campaign from an adventure in the server's local 5etools copy: pick an
 * adventure, choose what each chapter becomes, and create the campaign.
 */
export function AdventureImportDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (campaign: Campaign) => void;
}) {
  const [list, setList] = useState<{
    available: boolean;
    adventures: AdventureSummary[];
  } | null>(null);
  const [listError, setListError] = useState("");
  const [query, setQuery] = useState("");
  const [preview, setPreview] = useState<AdventurePreview | null>(null);
  const [roles, setRoles] = useState<AdventureChapterRole[]>([]);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [importMonsters, setImportMonsters] = useState(false);
  const [includeMaps, setIncludeMaps] = useState(true);
  const [progress, setProgress] = useState("");

  useEffect(() => {
    if (!open || list) return;
    let cancelled = false;
    listAdventures()
      .then((value) => {
        if (!cancelled) setList(value);
      })
      .catch((error: unknown) => {
        if (!cancelled)
          setListError(
            error instanceof Error
              ? error.message
              : "The adventure list could not be loaded.",
          );
      });
    return () => {
      cancelled = true;
    };
  }, [open, list]);

  const matches = useMemo(() => {
    const adventures = list?.adventures ?? [];
    const linked = linkedId(query);
    if (linked)
      return adventures.filter((item) => item.id.toLowerCase() === linked);
    const term = query.trim().toLowerCase();
    if (!term) return adventures;
    return adventures.filter((item) =>
      [item.name, item.storyline, item.id].some((value) =>
        value.toLowerCase().includes(term),
      ),
    );
  }, [list, query]);

  function close(value: boolean) {
    if (busy) return;
    onOpenChange(value);
    if (!value) {
      setPreview(null);
      setQuery("");
    }
  }

  async function choose(adventure: AdventureSummary) {
    setBusy(true);
    try {
      const value = await getAdventure(adventure.id);
      setPreview(value);
      setRoles(value.chapters.map((chapter) => chapter.role));
      setName(value.adventure.name.slice(0, 120));
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "The adventure could not be read.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function create() {
    if (!preview) return;
    setBusy(true);
    try {
      // Maps are copied in small batches first, so no request runs long.
      const images: Record<string, string> = {};
      const maps = { stored: 0, missing: 0, failed: 0, error: "" };
      if (mapsEnabled && includeMaps) {
        for (
          let start = 0;
          start < mapPaths.length;
          start += ADVENTURE_MAP_BATCH
        ) {
          setProgress(
            `Copying maps ${start + 1}–${Math.min(start + ADVENTURE_MAP_BATCH, mapPaths.length)} of ${mapPaths.length}…`,
          );
          const batch = await storeAdventureMaps(
            preview.adventure.id,
            mapPaths.slice(start, start + ADVENTURE_MAP_BATCH),
          );
          Object.assign(images, batch.images);
          maps.stored += batch.stored;
          maps.missing += batch.missing;
          maps.failed += batch.failed;
          maps.error ||= batch.error ?? "";
          // A whole batch failing (usually the image quota): stop copying.
          if (batch.failed && !batch.stored) {
            maps.failed += Math.max(
              0,
              mapPaths.length - start - ADVENTURE_MAP_BATCH,
            );
            break;
          }
        }
      }
      setProgress(
        importMonsters && creatureCount > 0
          ? "Creating the campaign and importing monsters…"
          : "Creating the campaign…",
      );
      const { campaign, monsters } = await createAdventureCampaign(
        preview.adventure.id,
        {
          name: name.trim() || preview.adventure.name,
          monsters: importMonsters && creatureCount > 0,
          maps: images,
          chapters: preview.chapters.map((chapter, position) => ({
            index: chapter.index,
            role: roles[position] ?? chapter.role,
          })),
        },
      );
      onCreated(campaign);
      if (maps.missing || maps.failed) {
        toast.warning(
          `${maps.stored} map${maps.stored === 1 ? "" : "s"} added to the notes; ${[
            maps.missing && `${maps.missing} not in the local copy`,
            maps.failed &&
              `${maps.failed} could not be stored${maps.error ? ` (${maps.error})` : ""}`,
          ]
            .filter(Boolean)
            .join("; ")}.`,
        );
      }
      if (monsters) {
        const notes = [
          monsters.missing.length &&
            `${monsters.missing.length} not found in the local copy (${monsters.missing.slice(0, 5).join(", ")}${monsters.missing.length > 5 ? ", …" : ""})`,
          monsters.withoutToken && `${monsters.withoutToken} without a token`,
        ].filter(Boolean);
        const message = `${monsters.imported} monster${monsters.imported === 1 ? "" : "s"} added to the Bestiary${notes.length ? `; ${notes.join("; ")}` : ""}.`;
        if (notes.length) toast.warning(message);
        else toast.success(message);
      }
      onOpenChange(false);
      setPreview(null);
      setQuery("");
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "The campaign could not be created.",
      );
    } finally {
      setBusy(false);
      setProgress("");
    }
  }

  const sessionCount = roles.filter((role) => role === "session").length;
  const creatureCount = new Set(
    preview?.chapters.flatMap((chapter, position) =>
      (roles[position] ?? chapter.role) === "skip"
        ? []
        : chapter.creatures.map((key) => key.toLowerCase()),
    ) ?? [],
  ).size;
  const mapPaths = [
    ...new Set(
      preview?.chapters.flatMap((chapter, position) =>
        (roles[position] ?? chapter.role) === "skip" ? [] : chapter.maps,
      ) ?? [],
    ),
  ];
  const mapCount = mapPaths.length;
  const mapsEnabled = Boolean(preview?.mapsAvailable) && mapCount > 0;
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[88vh] overflow-y-auto border-white/10 bg-[#151820] text-stone-100 sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>New campaign from adventure</DialogTitle>
          <DialogDescription className="text-stone-400">
            {preview
              ? "Each chapter set to Session becomes a planned session with the chapter's full text and maps in its notes."
              : "Adventures from this server's local 5etools copy."}
          </DialogDescription>
        </DialogHeader>
        {!preview && (
          <div className="space-y-3">
            {listError && <p className="text-sm text-red-300">{listError}</p>}
            {!list && !listError && (
              <p className="flex items-center gap-2 text-sm text-stone-400">
                <Loader2 className="size-4 animate-spin" /> Loading adventures…
              </p>
            )}
            {list && !list.available && (
              <p className="text-sm text-stone-300">
                This server has no local 5etools copy, so adventures cannot be
                imported. An administrator can add it by following
                &ldquo;Monster imports from a local 5etools copy&rdquo; in the
                Debian 13 LXC guide (docs/debian-13-lxc.md).
              </p>
            )}
            {list?.available && (
              <>
                <Input
                  aria-label="Search adventures"
                  placeholder="Search by name or storyline, or paste an adventure link"
                  value={query}
                  autoFocus
                  onChange={(event) => setQuery(event.target.value)}
                />
                <p className="text-xs text-stone-400">
                  {matches.length} of {list.adventures.length} adventures
                </p>
                <ul className="max-h-[52vh] space-y-1 overflow-y-auto">
                  {matches.map((adventure) => (
                    <li key={adventure.id}>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void choose(adventure)}
                        className="w-full rounded-md border border-white/10 px-3 py-2 text-left text-sm hover:border-amber-300/50 hover:bg-white/5 disabled:opacity-50"
                      >
                        <span className="font-medium">{adventure.name}</span>
                        <span className="block text-xs text-stone-400">
                          {[
                            adventure.storyline,
                            levels(adventure),
                            adventure.published,
                            `${adventure.chapters.length} chapters`,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
        {preview && (
          <div className="space-y-4">
            <label className="block text-sm">
              <span className="text-xs uppercase tracking-wider text-stone-400">
                Campaign name
              </span>
              <Input
                className="mt-1"
                maxLength={120}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <p className="text-xs text-stone-400">
              {[preview.adventure.storyline, levels(preview.adventure)]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <ol className="space-y-2">
              {preview.chapters.map((chapter, position) => (
                <li
                  key={chapter.index}
                  className="flex flex-wrap items-start justify-between gap-2 rounded-md border border-white/10 px-3 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{chapter.name}</p>
                    {chapter.sections.length > 0 && (
                      <p className="line-clamp-2 text-xs text-stone-400">
                        {chapter.sections.join(" · ")}
                      </p>
                    )}
                  </div>
                  <select
                    aria-label={`What ${chapter.name} becomes`}
                    className="h-8 rounded-md border border-white/10 bg-[#191d27] px-2 text-sm"
                    value={roles[position] ?? chapter.role}
                    onChange={(event) =>
                      setRoles((items) =>
                        items.map((role, index) =>
                          index === position
                            ? (event.target.value as AdventureChapterRole)
                            : role,
                        ),
                      )
                    }
                  >
                    {(Object.keys(roleLabels) as AdventureChapterRole[]).map(
                      (role) => (
                        <option key={role} value={role}>
                          {roleLabels[role]}
                        </option>
                      ),
                    )}
                  </select>
                </li>
              ))}
            </ol>
            <label className="flex items-start gap-3 rounded-md border border-white/10 px-3 py-2 text-sm">
              <input
                type="checkbox"
                className="mt-1 size-4 accent-amber-300"
                checked={mapsEnabled && includeMaps}
                disabled={!mapsEnabled}
                onChange={(event) => setIncludeMaps(event.target.checked)}
              />
              <span>
                Include the adventure&apos;s maps in the notes
                <span className="block text-xs text-stone-400">
                  {!mapCount
                    ? "The included chapters have no maps."
                    : preview.mapsAvailable
                      ? `${mapCount} map${mapCount === 1 ? "" : "s"}, including player versions, copied into your images (at most 2560 pixels wide). They count towards your image storage.`
                      : "This server's 5etools copy has no adventure maps. An administrator can add them under Administration → Update application → 5etools."}
                </span>
              </span>
            </label>
            <label className="flex items-start gap-3 rounded-md border border-white/10 px-3 py-2 text-sm">
              <input
                type="checkbox"
                className="mt-1 size-4 accent-amber-300"
                checked={importMonsters && creatureCount > 0}
                disabled={creatureCount === 0}
                onChange={(event) => setImportMonsters(event.target.checked)}
              />
              <span>
                Also import the adventure&apos;s monsters into the Bestiary
                <span className="block text-xs text-stone-400">
                  {creatureCount
                    ? `${creatureCount} creature${creatureCount === 1 ? "" : "s"} from the included chapters, with tokens, from the local 5etools copy.`
                    : "The included chapters name no creatures."}
                </span>
              </span>
            </label>
            <p className="text-sm text-stone-300">
              Creates {sessionCount} planned session
              {sessionCount === 1 ? "" : "s"}, each with its chapter&apos;s text
              in the session notes.{" "}
              {mapsEnabled && includeMaps
                ? "Maps are shown where the chapter shows them and listed in the campaign notes; other artwork is not included."
                : "Maps and images are not included."}{" "}
              The campaign is a copy you can change freely.
            </p>
            {progress && (
              <p
                role="status"
                className="flex items-center gap-2 text-sm text-amber-200"
              >
                <Loader2 className="size-4 animate-spin" /> {progress}
              </p>
            )}
            <div className="flex flex-wrap justify-between gap-2">
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() => setPreview(null)}
              >
                <ArrowLeft /> Back
              </Button>
              <Button
                className="bg-amber-300 text-black hover:bg-amber-200"
                disabled={busy || sessionCount === 0}
                onClick={() => void create()}
              >
                {busy ? <Loader2 className="animate-spin" /> : <BookOpen />}
                Create campaign
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
