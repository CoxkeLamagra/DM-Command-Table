/** One entry of the Administration "Recent errors" panel. */
export type RecentErrorEntry = {
  id: string;
  time: string;
  level: "warn" | "error";
  message: string;
  requestId?: string;
  method?: string;
  path?: string;
  status?: number;
  userId?: string;
  error?: { name: string; message: string; stack?: string };
  details?: Record<string, unknown>;
};

export type RecentErrorsState = {
  errors: RecentErrorEntry[];
  startedAt: string;
};
