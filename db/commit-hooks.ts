import type { DatabaseSync } from "node:sqlite";

type CommitListener = (database: DatabaseSync) => void;

// Next.js can bundle this module into several route chunks, so the listener
// registry lives on globalThis to stay shared by every copy in the process.
const REGISTRY = Symbol.for("dm-command-table.commit-listeners");
const registry = globalThis as typeof globalThis & {
  [REGISTRY]?: Set<CommitListener>;
};

function listeners(): Set<CommitListener> {
  return (registry[REGISTRY] ??= new Set());
}

/** Registers a callback that runs after every committed top-level transaction. */
export function onCommit(listener: CommitListener): () => void {
  listeners().add(listener);
  return () => listeners().delete(listener);
}

/** Called by `runTransaction` once a top-level transaction has committed. */
export function notifyCommit(database: DatabaseSync): void {
  for (const listener of listeners()) {
    try {
      listener(database);
    } catch {
      /* A listener must never turn a committed write into a failed request. */
    }
  }
}
