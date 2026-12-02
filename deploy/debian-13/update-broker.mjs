import { validateTarget } from "./build-update.mjs";
import net from "node:net";
import { spawn } from "node:child_process";
import {
  readFileSync,
  writeFileSync,
  renameSync,
  chmodSync,
  unlinkSync,
} from "node:fs";
import { pathToFileURL } from "node:url";

// Separate root-owned service. The socket grants only status and a fixed update
// action; client data never supplies an executable, argument or environment.
// It also runs the fixed 5etools helper (`check`, `update` or `maps`) for the
// local bestiary data and image checkouts, as a separate job with its own
// state. `maps` adds the adventure maps to the image checkout (opt-in, large).
/** @typedef {import("node:child_process").ChildProcessByStdio<null, import("node:stream").Readable, import("node:stream").Readable>} Child */
/** @typedef {"check" | "update" | "maps"} CatalogueMode */
/**
 * One checkout as reported by the 5etools helper, with every text field cut
 * to a fixed length.
 * @typedef {{
 *   id: string,
 *   status: string,
 *   path: string | null,
 *   branch: string | null,
 *   local: string | null,
 *   localDate: string | null,
 *   remote: string | null,
 *   previous: string | null,
 *   version: string | null,
 *   shallow: boolean | null,
 *   maps: boolean | null,
 *   message: string | null,
 * }} CatalogueRepository
 */
/**
 * @typedef {{
 *   id: string,
 *   mode: CatalogueMode,
 *   status: string,
 *   actor: string,
 *   startedAt: number,
 *   finishedAt: number | null,
 *   exitCode: number | null,
 *   log: string,
 *   repositories: CatalogueRepository[],
 *   checkedAt: number | null,
 *   checked: CatalogueRepository[],
 * }} CatalogueJob
 */
/** @typedef {{ id: string, status: string }} UpdateStep */
/**
 * @typedef {{
 *   id: string,
 *   status: string,
 *   target: string,
 *   actor: string,
 *   startedAt: number,
 *   finishedAt: number | null,
 *   exitCode: number | null,
 *   log: string,
 *   steps: UpdateStep[],
 * }} UpdateJob
 */
/** @param {{ statePath: string, launch?: (mode: CatalogueMode) => Child }} options */
export function createCatalogueRunner({
  statePath,
  launch = (mode) =>
    spawn(
      "/usr/bin/timeout",
      [
        "--signal=KILL",
        // Adding all adventure maps downloads about 2.5 GB.
        mode === "maps" ? "5400" : "1800",
        "/usr/bin/node",
        "/usr/local/lib/dm-command-table/update-5etools.mjs",
        mode,
      ],
      {
        cwd: "/",
        env: {
          PATH: "/usr/sbin:/usr/bin:/sbin:/bin",
          HOME: "/root",
          LANG: "C.UTF-8",
          ...(/^\d{1,7}$/.test(process.env.DMCT_5ETOOLS_MIN_FREE_MB ?? "")
            ? { DMCT_5ETOOLS_MIN_FREE_MB: process.env.DMCT_5ETOOLS_MIN_FREE_MB }
            : {}),
        },
        stdio: ["ignore", "pipe", "pipe"],
      },
    ),
}) {
  /** @type {CatalogueJob | null} */
  let job = null;
  try {
    job = JSON.parse(readFileSync(statePath, "utf8"));
  } catch {
    /* First run. */
  }
  const persist = () => {
    writeFileSync(statePath + ".next", JSON.stringify(job), { mode: 0o600 });
    renameSync(statePath + ".next", statePath);
  };
  if (job?.status === "running") {
    job.status = "interrupted";
    job.finishedAt = Date.now();
    job.log += "\nUpdate service restarted while this job was running.\n";
    persist();
  }
  /** @param {unknown} value @param {number} limit */
  const text = (value, limit) =>
    typeof value === "string" ? value.slice(0, limit) : null;
  /**
   * @param {string} json
   * @returns {CatalogueRepository | null}
   */
  function repository(json) {
    let value;
    try {
      value = JSON.parse(json);
    } catch {
      return null;
    }
    if (
      !value ||
      !["bestiary", "tokens"].includes(value.id) ||
      ![
        "current",
        "available",
        "updated",
        "missing",
        "not-git",
        "error",
      ].includes(value.status)
    )
      return null;
    return {
      id: value.id,
      status: value.status,
      path: text(value.path, 300),
      branch: text(value.branch, 100),
      local: text(value.local, 64),
      localDate: text(value.localDate, 40),
      remote: text(value.remote, 64),
      previous: text(value.previous, 64),
      version: text(value.version, 40),
      shallow: typeof value.shallow === "boolean" ? value.shallow : null,
      maps: typeof value.maps === "boolean" ? value.maps : null,
      message: text(value.message, 1000),
    };
  }
  /** @param {string | Buffer} data */
  function append(data) {
    const current = /** @type {{ log: string }} */ (job);
    const output = Buffer.from(
      current.log + data.toString("utf8").replace(/\x1b\[[0-9;]*[a-zA-Z]/g, ""),
    );
    let offset = Math.max(0, output.length - 65536);
    while ((output[offset] & 0xc0) === 0x80) offset++;
    current.log = output.subarray(offset).toString("utf8");
    persist();
  }
  /** @param {CatalogueMode} mode @param {string} actor */
  function start(mode, actor) {
    if (job?.status === "running") return;
    job = {
      id: crypto.randomUUID(),
      mode,
      status: "running",
      actor,
      startedAt: Date.now(),
      finishedAt: null,
      exitCode: null,
      log: "",
      repositories: [],
      // Keep the last check's answer visible while a new job runs.
      checkedAt: job?.checkedAt ?? null,
      checked: job?.checked ?? [],
    };
    persist();
    /** @param {number} code */
    const finish = (code) => {
      const current = /** @type {CatalogueJob} */ (job);
      if (current.status !== "running") return;
      current.status = code === 0 ? "succeeded" : "failed";
      current.exitCode = code;
      current.finishedAt = Date.now();
      if (current.repositories.length) {
        current.checked = current.repositories;
        current.checkedAt = current.finishedAt;
      }
      persist();
    };
    try {
      const child = launch(mode);
      let pending = "";
      child.stdout.on("data", (data) => {
        pending += data.toString("utf8");
        const lines = pending.split("\n");
        pending = /** @type {string} */ (lines.pop()).slice(-8192);
        let log = "";
        for (const line of lines) {
          if (!line.startsWith("@@REPO ")) {
            log += line + "\n";
            continue;
          }
          const value = repository(line.slice(7));
          if (!value) continue;
          const current = /** @type {CatalogueJob} */ (job);
          current.repositories = current.repositories
            .filter((item) => item.id !== value.id)
            .concat(value);
        }
        if (log) append(log);
        else persist();
      });
      child.stderr.on("data", append);
      child.on("error", () => {
        append("Could not launch the 5etools updater.\n");
        finish(-1);
      });
      child.on("close", (code) => finish(code ?? -1));
    } catch {
      append("Could not launch the 5etools updater.\n");
      finish(-1);
    }
  }
  return { start, state: () => job };
}

/** @param {{ socketPath: string, statePath: string, target?: string, catalogueStatePath?: string, launchCatalogue?: (mode: CatalogueMode) => Child, launch?: () => Child }} options */
export function createUpdateBroker({
  socketPath,
  statePath,
  catalogueStatePath = statePath.replace(/[^/]*$/, "catalogue.json"),
  launchCatalogue,
  target = "latest",
  launch = () =>
    spawn("/usr/local/sbin/update-dm-command-table", [target], {
      cwd: "/",
      env: {
        PATH: "/usr/sbin:/usr/bin:/sbin:/bin",
        HOME: "/root",
        LANG: "C.UTF-8",
      },
      stdio: ["ignore", "pipe", "pipe"],
    }),
}) {
  if (target !== "staged") validateTarget(target);
  const catalogue = createCatalogueRunner({
    statePath: catalogueStatePath,
    ...(launchCatalogue ? { launch: launchCatalogue } : {}),
  });
  /** @type {UpdateJob | null} */
  let job = null;
  try {
    job = JSON.parse(readFileSync(statePath, "utf8"));
  } catch {
    /* First run. */
  }
  const persist = () => {
    writeFileSync(statePath + ".next", JSON.stringify(job), { mode: 0o600 });
    renameSync(statePath + ".next", statePath);
  };
  if (job?.status === "running") {
    job.status = "interrupted";
    job.finishedAt = Date.now();
    for (const step of job.steps ?? [])
      if (step.status === "running") step.status = "failed";
    job.log +=
      "\nUpdate service restarted; inspect the service and current release before retrying.\n";
    persist();
  }
  /** @param {string | Buffer} data */
  function append(data) {
    const current = /** @type {{ log: string }} */ (job);
    const output = Buffer.from(
      current.log + data.toString("utf8").replace(/\x1b\[[0-9;]*[a-zA-Z]/g, ""),
    );
    let offset = Math.max(0, output.length - 65536);
    while ((output[offset] & 0xc0) === 0x80) offset++;
    current.log = output.subarray(offset).toString("utf8");
    persist();
  }
  /** @param {string} actor */
  function start(actor) {
    if (job?.status === "running") return;
    job = {
      id: crypto.randomUUID(),
      status: "running",
      target,
      actor,
      startedAt: Date.now(),
      finishedAt: null,
      exitCode: null,
      log: "",
      steps: [],
    };
    persist();
    let child;
    /** @param {number} code */
    const finish = (code) => {
      const current = /** @type {UpdateJob} */ (job);
      if (current.status !== "running") return;
      current.status = code === 0 ? "succeeded" : "failed";
      current.exitCode = code;
      current.finishedAt = Date.now();
      for (const step of current.steps)
        if (step.status === "running")
          step.status = code === 0 ? "succeeded" : "failed";
      persist();
    };
    try {
      child = launch();
      let pending = "";
      child.stdout.on("data", (data) => {
        pending = pending + data.toString("utf8");
        const current = /** @type {UpdateJob} */ (job);
        const lines = pending.split("\n");
        pending = /** @type {string} */ (lines.pop()).slice(-1024);
        for (const line of lines) {
          if (line === "@@DONE rollback") {
            const step = current.steps.find((step) => step.id === "rollback");
            if (step) step.status = "succeeded";
            continue;
          }
          const match = line.match(
            /^@@STEP (prerequisites|current|fetch|install|verify|test|build|browser|package|stage|backup|switch|health|cleanup|rollback)$/,
          );
          if (!match) continue;
          for (const step of current.steps)
            if (step.status === "running")
              step.status = match[1] === "rollback" ? "failed" : "succeeded";
          if (!current.steps.some((step) => step.id === match[1]))
            current.steps.push({ id: match[1], status: "running" });
        }
        append(data);
      });
      child.stderr.on("data", append);
      child.on("error", () => {
        append("Could not launch the installed updater.\n");
        finish(-1);
      });
      child.on("close", (code) => finish(code ?? -1));
    } catch {
      append("Could not launch the installed updater.\n");
      finish(-1);
    }
  }
  /** @param {Record<string, unknown>} request */
  function handle(request) {
    const keys = Object.keys(request).sort().join(",");
    const actor =
      keys === "action,actor" &&
      typeof request.actor === "string" &&
      /^[a-zA-Z0-9-]{1,64}$/.test(request.actor)
        ? request.actor
        : null;
    if (request.action === "start" && actor) start(actor);
    else if (request.action === "catalogue-check" && actor)
      catalogue.start("check", actor);
    else if (request.action === "catalogue-update" && actor)
      catalogue.start("update", actor);
    else if (request.action === "catalogue-maps" && actor)
      catalogue.start("maps", actor);
    else if (!(request.action === "status" && keys === "action"))
      throw new Error("Invalid request");
    return structuredClone({
      available: true,
      target,
      job,
      catalogue: { job: catalogue.state(), features: ["maps"] },
    });
  }
  let connections = 0;
  const server = net.createServer((socket) => {
    if (++connections > 16) {
      socket.destroy();
      connections--;
      return;
    }
    socket.on("close", () => connections--);
    socket.on("error", () => {});
    socket.setTimeout(5000, () => socket.destroy());
    let bytes = 0,
      input = "",
      handled = false;
    socket.on("data", (chunk) => {
      if (handled) return;
      bytes += chunk.length;
      if (bytes > 1024) {
        socket.destroy();
        return;
      }
      input += chunk.toString("utf8");
      if (!input.includes("\n")) return;
      handled = true;
      try {
        const request = JSON.parse(input.slice(0, input.indexOf("\n")));
        socket.end(JSON.stringify(handle(request)) + "\n");
      } catch {
        socket.end(JSON.stringify({ error: "Invalid update request." }) + "\n");
      }
    });
  });
  return {
    handle,
    server,
    listen: () =>
      /** @type {Promise<void>} */ (
        new Promise((resolve, reject) => {
          // systemd owns the containing directory; only root can replace this socket.
          try {
            unlinkSync(socketPath);
          } catch (error) {
            if (/** @type {NodeJS.ErrnoException} */ (error).code !== "ENOENT")
              return reject(error);
          }
          server.once("error", reject);
          server.listen(socketPath, () => {
            chmodSync(socketPath, 0o660);
            resolve();
          });
        })
      ),
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  if (process.getuid?.() !== 0)
    throw new Error("Update broker must run as root.");
  const broker = createUpdateBroker({
    socketPath: "/run/dm-command-table-updater/control.sock",
    statePath: "/var/lib/dm-command-table-updater/latest.json",
    catalogueStatePath: "/var/lib/dm-command-table-updater/catalogue.json",
    target: process.env.DM_COMMAND_TABLE_UPDATE_TARGET || "latest",
  });
  await broker.listen();
}
