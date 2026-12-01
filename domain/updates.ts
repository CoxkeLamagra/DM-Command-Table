export type UpdateJob = {
  id: string;
  status: "running" | "succeeded" | "failed" | "interrupted";
  target: string;
  actor: string;
  startedAt: number;
  finishedAt: number | null;
  exitCode: number | null;
  log: string;
  steps: { id: string; status: "running" | "succeeded" | "failed" }[];
};
export type UpdateState = {
  available: boolean;
  target?: string;
  job: UpdateJob | null;
  /** `features` lists optional jobs ("maps" since 12.8). */
  catalogue?: { job: CatalogueJob | null; features?: string[] };
};

/** One local 5etools checkout, as the broker's 5etools helper last saw it. */
export type CatalogueRepository = {
  id: "bestiary" | "tokens";
  status: "current" | "available" | "updated" | "missing" | "not-git" | "error";
  path: string | null;
  branch: string | null;
  local: string | null;
  localDate: string | null;
  remote: string | null;
  previous: string | null;
  version: string | null;
  shallow: boolean | null;
  /** Image checkout only: whether it holds the adventure maps. */
  maps?: boolean | null;
  message: string | null;
};
export type CatalogueJob = {
  id: string;
  mode: "check" | "update" | "maps";
  status: "running" | "succeeded" | "failed" | "interrupted";
  actor: string;
  startedAt: number;
  finishedAt: number | null;
  exitCode: number | null;
  log: string;
  repositories: CatalogueRepository[];
  checkedAt: number | null;
  checked: CatalogueRepository[];
};
/** `supported` is false when the installed broker predates 5etools updates. */
export type CatalogueUpdateState = {
  available: boolean;
  supported: boolean;
  /** Whether the installed broker can add the adventure maps. */
  mapsSupported: boolean;
  job: CatalogueJob | null;
};
