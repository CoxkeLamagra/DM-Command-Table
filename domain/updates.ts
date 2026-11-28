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
  catalogue?: { job: CatalogueJob | null };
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
  message: string | null;
};
export type CatalogueJob = {
  id: string;
  mode: "check" | "update";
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
  job: CatalogueJob | null;
};
