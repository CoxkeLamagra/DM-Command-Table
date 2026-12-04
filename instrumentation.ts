import type { Instrumentation } from "next";

/** Process-wide hooks: log crashes and render errors that no route catches. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { logger } = await import("./server/support/logger.ts");
  const { APPLICATION_VERSION } = await import("./lib/version.ts");
  logger.info("Server starting", {
    version: APPLICATION_VERSION,
    node: process.version,
  });
  process.on("unhandledRejection", (error) => {
    logger.error("Unhandled promise rejection", { error });
  });
  process.on("uncaughtExceptionMonitor", (error, origin) => {
    logger.error("Uncaught exception", { error, origin });
  });
}

export const onRequestError: Instrumentation.onRequestError = async (
  error,
  request,
  context,
) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { logger } = await import("./server/support/logger.ts");
  logger.error("Unhandled render error", {
    error,
    method: request.method,
    path: request.path.split("?")[0],
    routePath: context.routePath,
    routeType: context.routeType,
  });
};
