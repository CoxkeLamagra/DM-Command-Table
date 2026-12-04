/** One verified local backup folder, as listed in Administration. */
export type BackupSummary = {
  /** Folder name: the creation timestamp followed by a UUID. */
  name: string;
  createdAt: string;
  /** Database plus image bytes on disk. */
  sizeBytes: number;
  screenshotCount: number;
};

export type BackupState = {
  backups: BackupSummary[];
  /** Folder that holds the backups on the server. */
  directory: string;
  /** Automatic backups kept by the daily job; 0 keeps every backup. */
  keep: number | null;
  /** Whether a backup is being created right now from Administration. */
  creating: boolean;
  /** The latest backup started from Administration since the server started. */
  last:
    | { status: "running"; startedAt: string }
    | { status: "succeeded"; startedAt: string; name: string }
    | { status: "failed"; startedAt: string; error: string }
    | null;
};
