import { logger } from "./server/support/logger.ts";
import { APPLICATION_VERSION } from "./lib/version.ts";

/**
 * Node.js-only start-up hooks. Kept out of instrumentation.ts so the Edge
 * bundle never sees `process.on` or `process.version`, which Turbopack
 * reports as unsupported Edge Runtime APIs at build time.
 */
export function registerNodeInstrumentation() {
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
