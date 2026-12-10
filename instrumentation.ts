import type { Instrumentation } from "next";

/** Process-wide hooks: log crashes and render errors that no route catches. */
export async function register() {
  // Next.js recommends this exact shape: the bundler removes the import for
  // the Edge runtime, so Node.js APIs never reach the Edge bundle.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { registerNodeInstrumentation } =
      await import("./instrumentation-node.ts");
    registerNodeInstrumentation();
  }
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
