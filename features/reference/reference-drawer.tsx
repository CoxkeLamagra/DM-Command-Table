"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ArrowLeft, BookOpenText, Search, Star, X } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  loadReferenceEntry,
  loadReferenceStatus,
  searchReference,
  type ReferenceStatus,
} from "@/features/shared/api";
import {
  spellLevelLabel,
  type EditionFilter,
  type ReferenceDetail,
  type ReferenceKind,
  type ReferenceLink,
  type ReferenceSummary,
} from "@/domain/rules-reference";
import { isTextEntry } from "@/features/combat/combat-shortcuts";
import { ReferenceBlocks, ReferenceInline } from "./reference-content";
import {
  sameEntry,
  setRulesEdition,
  toggleFavourite,
  useReferencePreferences,
  type Favourite,
} from "./reference-preferences";

type ReferenceApi = {
  /** Opens the lookup; with a target it shows that entry. */
  open: (target?: ReferenceLink) => void;
  close: () => void;
  isOpen: boolean;
};

const ReferenceContext = createContext<ReferenceApi | null>(null);

/** The rules lookup, or null outside the workspace (links then render as text). */
export function useReference(): ReferenceApi | null {
  return useContext(ReferenceContext);
}

const KIND_LABELS: Record<ReferenceKind, string> = {
  spell: "Spells",
  item: "Items",
  condition: "Conditions",
};

/** Whether a key press happened while typing, where "/" must stay a character. */
function typing(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)
  );
}

export function ReferenceProvider({ children }: { children: ReactNode }) {
  const [isOpen, setOpen] = useState(false);
  // Entries opened in the drawer; the last one is shown, Back pops it.
  const [history, setHistory] = useState<ReferenceLink[]>([]);
  const [focusRequest, setFocusRequest] = useState(0);
  // Over a modal dialog (a Bestiary entry) the lookup is modal too, so it
  // can take the keyboard and pointer; elsewhere (Combat) it is a side panel
  // that leaves the screen usable.
  const [modal, setModal] = useState(false);
  // Whether the first entry was picked from the search, so Esc returns there.
  const [fromSearch, setFromSearch] = useState(true);
  const openRef = useRef(false);
  const open = useCallback((link?: ReferenceLink) => {
    const wasOpen = openRef.current;
    openRef.current = true;
    setModal(
      !!document.querySelector(
        '[role="dialog"][data-state="open"]:not([aria-modal="false"]), [role="alertdialog"][data-state="open"]',
      ),
    );
    setOpen(true);
    setHistory((items) => (link ? [...(wasOpen ? items : []), link] : []));
    if (!link) setFromSearch(true);
    else if (!wasOpen) setFromSearch(false);
    setFocusRequest((value) => value + 1);
  }, []);
  const close = useCallback(() => {
    openRef.current = false;
    setOpen(false);
  }, []);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (
        event.key !== "/" ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.defaultPrevented ||
        typing(event.target)
      )
        return;
      event.preventDefault();
      open();
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [open]);
  const api = useMemo(() => ({ open, close, isOpen }), [open, close, isOpen]);
  return (
    <ReferenceContext.Provider value={api}>
      {children}
      {isOpen && (
        <ReferenceDrawer
          key={modal ? "modal" : "panel"}
          modal={modal}
          fromSearch={fromSearch}
          history={history}
          setHistory={setHistory}
          focusRequest={focusRequest}
          onClose={close}
        />
      )}
    </ReferenceContext.Provider>
  );
}

const detailCache = new Map<string, Promise<ReferenceDetail>>();
function cachedEntry(link: ReferenceLink, edition: EditionFilter) {
  const key = `${link.kind}|${link.name.toLowerCase()}|${(link.source ?? "").toLowerCase()}|${edition}`;
  let found = detailCache.get(key);
  if (!found) {
    found = loadReferenceEntry(link.kind, link.name, link.source, edition);
    found.catch(() => detailCache.delete(key));
    detailCache.set(key, found);
    while (detailCache.size > 200)
      detailCache.delete(detailCache.keys().next().value!);
  }
  return found;
}

let statusPromise: Promise<ReferenceStatus> | null = null;
function cachedStatus() {
  statusPromise ??= loadReferenceStatus();
  statusPromise.catch(() => {
    statusPromise = null;
  });
  return statusPromise;
}

type Filters = {
  kind: ReferenceKind | "all";
  level: string;
  school: string;
  className: string;
  rarity: string;
  type: string;
};
const NO_FILTERS: Filters = {
  kind: "all",
  level: "",
  school: "",
  className: "",
  rarity: "",
  type: "",
};

function ReferenceDrawer({
  modal,
  fromSearch,
  history,
  setHistory,
  focusRequest,
  onClose,
}: {
  modal: boolean;
  fromSearch: boolean;
  history: ReferenceLink[];
  setHistory: (update: (items: ReferenceLink[]) => ReferenceLink[]) => void;
  focusRequest: number;
  onClose: () => void;
}) {
  const { edition, favourites } = useReferencePreferences();
  const [status, setStatus] = useState<ReferenceStatus | null>(null);
  const [statusError, setStatusError] = useState("");
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [results, setResults] = useState<{
    key: string;
    items: ReferenceSummary[];
    total: number;
    error: string;
  } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const current = history.at(-1);

  // Each open(): focus the search box, or the drawer when it shows an entry
  // opened from a link, so Esc and Tab work there straight away.
  const showingEntry = useRef(!!current);
  useEffect(() => {
    showingEntry.current = !!current;
  });
  const focusTarget = () => {
    if (showingEntry.current) panel.current?.focus();
    else input.current?.select();
  };
  const firstRequest = useRef(focusRequest);
  useEffect(() => {
    // The first one is handled when the dialog opens (onOpenAutoFocus).
    if (focusRequest === firstRequest.current) return;
    requestAnimationFrame(() => {
      if (showingEntry.current) panel.current?.focus();
      else input.current?.select();
    });
  }, [focusRequest]);

  // Following a link re-renders the entry; keep the keyboard in the drawer.
  useEffect(() => {
    if (!current) return;
    const focus = document.activeElement;
    if (!focus || focus === document.body) panel.current?.focus();
  }, [current]);

  useEffect(() => {
    let active = true;
    cachedStatus().then(
      (value) => active && setStatus(value),
      (error: Error) => active && setStatusError(error.message),
    );
    return () => {
      active = false;
    };
  }, []);

  const filtered =
    filters.level !== "" ||
    !!filters.school ||
    !!filters.className ||
    !!filters.rarity ||
    !!filters.type;
  const search = {
    q: query.trim(),
    kind: filters.kind === "all" ? undefined : filters.kind,
    edition,
    level: filters.level === "" ? undefined : Number(filters.level),
    school: filters.school || undefined,
    class: filters.className || undefined,
    rarity: filters.rarity || undefined,
    type: filters.type || undefined,
  };
  const searchKey = JSON.stringify(search);
  const active = !!search.q || filtered;
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      searchReference(JSON.parse(searchKey), controller.signal).then(
        (value) => {
          if (!controller.signal.aborted)
            setResults({
              key: searchKey,
              items: value.results,
              total: value.total,
              error: "",
            });
        },
        (error: Error) => {
          if (!controller.signal.aborted)
            setResults({
              key: searchKey,
              items: [],
              total: 0,
              error: error.message,
            });
        },
      );
    }, 150);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [active, searchKey]);
  const shown = active ? results : null;
  const searching = active && results?.key !== searchKey;

  const openEntry = (link: ReferenceLink) =>
    setHistory((items) => [...items, link]);
  const back = () => setHistory((items) => items.slice(0, -1));
  const setKind = (kind: Filters["kind"]) =>
    setFilters((value) => ({
      ...NO_FILTERS,
      kind,
      // Keep the filters that still apply to the chosen kind.
      ...(kind === "spell"
        ? {
            level: value.level,
            school: value.school,
            className: value.className,
          }
        : kind === "item"
          ? { rarity: value.rarity, type: value.type }
          : {}),
    }));

  return (
    <DialogPrimitive.Root open modal={modal}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          ref={panel}
          tabIndex={-1}
          aria-modal={modal ? "true" : "false"}
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            focusTarget();
          }}
          onCloseAutoFocus={(event) => {
            if (!modal) event.preventDefault();
          }}
          // Clicking the page beside the panel keeps it open.
          onInteractOutside={(event) => event.preventDefault()}
          onEscapeKeyDown={(event) => {
            // Esc goes back one entry, then closes, while the keyboard is in
            // the drawer or nowhere in particular. In a field elsewhere it only
            // leaves the field, as on the Combat screen.
            event.preventDefault();
            const focus = document.activeElement;
            if (
              focus instanceof HTMLElement &&
              focus !== document.body &&
              !panel.current?.contains(focus)
            ) {
              if (isTextEntry(focus)) focus.blur();
              return;
            }
            if (history.length > 1 || (current && fromSearch)) back();
            else onClose();
          }}
          className="fixed inset-y-0 right-0 z-50 flex w-full flex-col border-l border-white/10 bg-[#10131a] text-stone-200 shadow-2xl outline-none sm:w-[30rem]"
        >
          <div className="flex items-center gap-2 border-b border-white/10 p-3">
            {current ? (
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label="Back"
                title="Back (Esc)"
                onClick={back}
              >
                <ArrowLeft />
              </Button>
            ) : (
              <BookOpenText className="ml-1 size-5 shrink-0 text-amber-200" />
            )}
            <DialogPrimitive.Title className="flex-1 font-serif text-lg">
              Rules lookup
            </DialogPrimitive.Title>
            <label className="sr-only" htmlFor="reference-edition">
              Rules edition
            </label>
            <select
              id="reference-edition"
              className="h-8 rounded-md border border-white/10 bg-[#191d27] px-2 text-xs"
              value={edition}
              title="Which printing to show when a rule exists in both"
              onChange={(event) =>
                setRulesEdition(event.target.value as EditionFilter)
              }
            >
              <option value="2024">2024 rules</option>
              <option value="2014">2014 rules</option>
              <option value="all">Both editions</option>
            </select>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Close rules lookup"
              title="Close"
              onClick={onClose}
            >
              <X />
            </Button>
          </div>
          {current ? (
            <EntryView
              key={`${current.kind}|${current.name}|${current.source ?? ""}|${edition}`}
              link={current}
              edition={edition}
              favourites={favourites}
              onLink={openEntry}
              onSearch={(name) => {
                setHistory(() => []);
                setQuery(name);
                requestAnimationFrame(() => input.current?.focus());
              }}
            />
          ) : (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="space-y-2 border-b border-white/10 p-3">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-stone-500" />
                  <Input
                    ref={input}
                    aria-label="Search spells, items and conditions"
                    placeholder="Search spells, items and conditions…"
                    className="pl-8"
                    value={query}
                    maxLength={200}
                    onChange={(event) => setQuery(event.target.value)}
                    onKeyDown={(event) => {
                      if (
                        event.key === "Enter" &&
                        !searching &&
                        shown?.items[0]
                      )
                        openEntry(shown.items[0]);
                    }}
                  />
                </div>
                <div
                  role="group"
                  aria-label="Kind"
                  className="flex flex-wrap gap-1"
                >
                  {(["all", "spell", "item", "condition"] as const).map(
                    (kind) => (
                      <button
                        key={kind}
                        type="button"
                        aria-pressed={filters.kind === kind}
                        onClick={() => setKind(kind)}
                        className={`rounded-full px-3 py-1 text-xs ${filters.kind === kind ? "bg-primary text-primary-foreground" : "bg-white/5 text-stone-300 hover:bg-white/10"}`}
                      >
                        {kind === "all" ? "All" : KIND_LABELS[kind]}
                      </button>
                    ),
                  )}
                </div>
                {filters.kind === "spell" && status && (
                  <div className="flex flex-wrap gap-1">
                    <FilterSelect
                      label="Spell level"
                      value={filters.level}
                      onChange={(level) =>
                        setFilters((value) => ({ ...value, level }))
                      }
                      options={Array.from({ length: 10 }, (_, level) => [
                        String(level),
                        spellLevelLabel(level),
                      ])}
                      all="Any level"
                    />
                    <FilterSelect
                      label="School"
                      value={filters.school}
                      onChange={(school) =>
                        setFilters((value) => ({ ...value, school }))
                      }
                      options={status.facets.schools.map(({ code, name }) => [
                        code,
                        name,
                      ])}
                      all="Any school"
                    />
                    <FilterSelect
                      label="Class"
                      value={filters.className}
                      onChange={(className) =>
                        setFilters((value) => ({ ...value, className }))
                      }
                      options={status.facets.classes.map((name) => [
                        name,
                        name,
                      ])}
                      all="Any class"
                    />
                  </div>
                )}
                {filters.kind === "item" && status && (
                  <div className="flex flex-wrap gap-1">
                    <FilterSelect
                      label="Rarity"
                      value={filters.rarity}
                      onChange={(rarity) =>
                        setFilters((value) => ({ ...value, rarity }))
                      }
                      options={status.facets.rarities.map((rarity) => [
                        rarity,
                        rarity === "none" ? "mundane" : rarity,
                      ])}
                      all="Any rarity"
                    />
                    <FilterSelect
                      label="Item type"
                      value={filters.type}
                      onChange={(type) =>
                        setFilters((value) => ({ ...value, type }))
                      }
                      options={status.facets.itemTypes.map((type) => [
                        type,
                        type,
                      ])}
                      all="Any type"
                    />
                  </div>
                )}
              </div>
              <div
                className="min-h-0 flex-1 overflow-y-auto p-3"
                aria-live="polite"
              >
                {statusError ? (
                  <p className="text-sm text-red-300">{statusError}</p>
                ) : status && !status.available ? (
                  <p className="text-sm text-stone-400">
                    The server has no local 5etools copy, so there is nothing to
                    look up. An administrator can add one; see the operations
                    guide.
                  </p>
                ) : shown?.error && !searching ? (
                  <p className="text-sm text-red-300">{shown.error}</p>
                ) : active ? (
                  <>
                    <p className="mb-2 text-xs text-stone-500">
                      {searching || !shown
                        ? "Searching…"
                        : shown.total > shown.items.length
                          ? `Showing ${shown.items.length} of ${shown.total}; refine the search for more.`
                          : `${shown.total} result${shown.total === 1 ? "" : "s"}`}
                    </p>
                    {shown && (
                      <ResultList
                        items={shown.items}
                        favourites={favourites}
                        onOpen={openEntry}
                      />
                    )}
                  </>
                ) : (
                  <>
                    <h3 className="mb-2 text-xs uppercase tracking-wider text-stone-400">
                      Pinned
                    </h3>
                    {favourites.length ? (
                      <ResultList
                        items={favourites}
                        favourites={favourites}
                        onOpen={openEntry}
                      />
                    ) : (
                      <p className="text-sm text-stone-400">
                        Pin spells, items and conditions with the star to keep
                        them here.
                      </p>
                    )}
                    {status && (
                      <p className="mt-6 text-xs text-stone-500">
                        {status.spells.toLocaleString("en")} spells,{" "}
                        {status.items.toLocaleString("en")} items and{" "}
                        {status.conditions} conditions from the local 5etools
                        copy. Press{" "}
                        <kbd className="rounded bg-white/10 px-1">/</kbd>{" "}
                        anywhere to search, Esc to close.
                      </p>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
  all,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: string[][];
  all: string;
}) {
  return (
    <select
      aria-label={label}
      className="h-8 min-w-0 flex-1 rounded-md border border-white/10 bg-[#191d27] px-2 text-xs"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">{all}</option>
      {options.map(([optionValue, optionLabel]) => (
        <option key={optionValue} value={optionValue}>
          {optionLabel}
        </option>
      ))}
    </select>
  );
}

function ResultList({
  items,
  favourites,
  onOpen,
}: {
  items: (ReferenceSummary | Favourite)[];
  favourites: Favourite[];
  onOpen: (link: ReferenceLink) => void;
}) {
  if (!items.length)
    return <p className="text-sm text-stone-400">Nothing matches.</p>;
  return (
    <ul className="space-y-1">
      {items.map((item) => {
        const pinned = favourites.some((value) => sameEntry(value, item));
        const meta = "meta" in item ? item.meta : KIND_LABELS[item.kind];
        return (
          <li
            key={`${item.kind}|${item.name}|${item.source ?? ""}`}
            className="flex items-start gap-1 rounded-md hover:bg-white/5"
          >
            <button
              type="button"
              className="min-w-0 flex-1 px-2 py-1.5 text-left"
              onClick={() => onOpen(item)}
            >
              <span className="block truncate text-sm text-stone-100">
                {item.name}
                {item.source && (
                  <span className="ml-2 text-xs text-stone-500">
                    {item.source}
                  </span>
                )}
              </span>
              <span className="block truncate text-xs text-stone-400">
                {meta}
              </span>
            </button>
            <PinButton entry={item} pinned={pinned} />
          </li>
        );
      })}
    </ul>
  );
}

function PinButton({ entry, pinned }: { entry: Favourite; pinned: boolean }) {
  return (
    <Button
      size="icon-sm"
      variant="ghost"
      className="mt-1 shrink-0"
      aria-pressed={pinned}
      aria-label={pinned ? `Unpin ${entry.name}` : `Pin ${entry.name}`}
      title={pinned ? "Unpin" : "Pin to favourites"}
      onClick={() =>
        toggleFavourite({
          kind: entry.kind,
          name: entry.name,
          source: entry.source,
        })
      }
    >
      <Star
        className={pinned ? "fill-amber-300 text-amber-300" : "text-stone-500"}
      />
    </Button>
  );
}

function EntryView({
  link,
  edition,
  favourites,
  onLink,
  onSearch,
}: {
  link: ReferenceLink;
  edition: EditionFilter;
  favourites: Favourite[];
  onLink: (link: ReferenceLink) => void;
  onSearch: (name: string) => void;
}) {
  const [entry, setEntry] = useState<ReferenceDetail | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    cachedEntry(link, edition).then(
      (value) => active && setEntry(value),
      (failure: Error) => active && setError(failure.message),
    );
    return () => {
      active = false;
    };
  }, [link, edition]);
  if (error)
    return (
      <div className="p-4 text-sm">
        <p className="text-stone-300">{error}</p>
        <Button
          variant="outline"
          size="sm"
          className="mt-3"
          onClick={() => onSearch(link.name)}
        >
          <Search /> Search for “{link.name}”
        </Button>
      </div>
    );
  if (!entry) return <p className="p-4 text-sm text-stone-400">Loading…</p>;
  const pinned = favourites.some((value) => sameEntry(value, entry));
  return (
    <article
      aria-label={entry.name}
      className="min-h-0 flex-1 overflow-y-auto p-4 text-sm leading-relaxed"
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="font-serif text-2xl text-amber-100">{entry.name}</h3>
          <p className="text-sm italic text-stone-400">{entry.meta}</p>
          <p className="mt-1 text-xs text-stone-500">
            {entry.source}
            {entry.edition ? ` · ${entry.edition} rules` : ""}
          </p>
        </div>
        <PinButton entry={entry} pinned={pinned} />
      </div>
      {!!entry.properties.length && (
        <dl className="mt-3 space-y-0.5 border-y border-white/10 py-2">
          {entry.properties.map((property) => (
            <div key={property.label}>
              <dt className="inline font-semibold text-stone-100">
                {property.label}:{" "}
              </dt>
              <dd className="inline">
                <ReferenceInline content={property.value} onLink={onLink} />
              </dd>
            </div>
          ))}
        </dl>
      )}
      <div className="mt-2">
        <ReferenceBlocks blocks={entry.blocks} onLink={onLink} />
      </div>
    </article>
  );
}

/** The sidebar entry that opens the lookup. */
export function RulesLookupButton({
  className,
  labelClass,
  onOpened,
}: {
  className: string;
  labelClass: string;
  onOpened?: () => void;
}) {
  const reference = useReference();
  return (
    <button
      type="button"
      aria-label="Rules lookup"
      title="Rules lookup (/)"
      aria-expanded={reference?.isOpen ?? false}
      onClick={() => {
        if (reference?.isOpen) reference.close();
        else reference?.open();
        onOpened?.();
      }}
      className={className}
    >
      <BookOpenText className="size-4" />
      <span className={`${labelClass} flex-1`}>Rules lookup</span>
      <kbd
        className={`${labelClass} rounded bg-white/10 px-1.5 text-[10px] text-stone-400`}
      >
        /
      </kbd>
    </button>
  );
}
