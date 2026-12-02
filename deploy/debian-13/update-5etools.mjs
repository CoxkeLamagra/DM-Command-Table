import { execFile } from "node:child_process";
import {
  existsSync,
  lstatSync,
  readFileSync,
  realpathSync,
  statSync,
  statfsSync,
} from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

// Checks and updates the local 5etools copies the bestiary import reads:
// the data checkout (5etools-src) and, when it is its own Git checkout, the
// image folder `img/` (usually a sparse clone of 5etools-img holding
// bestiary/tokens, linked as img). Started by the root update broker with a
// fixed mode; Git runs as the owner of each checkout, never on client input.
// Mode `maps` adds the adventure maps (adventure/, about 2.5 GB) to the sparse
// image checkout; later updates keep them current like the tokens.
// Each repository's result is printed as one `@@REPO <json>` line.

export const DEFAULT_ROOT = "/opt/5etools-src";
const SAFE_PATH = /^\/[A-Za-z0-9._/-]{1,255}$/;
const GIT_TIMEOUT_MS = 85 * 60 * 1000;
/** Free space needed before adding the maps: about 5.1 GiB plus headroom. */
export const MAPS_MINIMUM_FREE_MB = 7168;
export const MAPS_FOLDER = "adventure";

/** @typedef {{ uid: number, gid: number }} Owner */
/** @typedef {(cwd: string, args: string[], owner?: Owner) => Promise<string>} GitRunner */
/** @typedef {(args: string[]) => Promise<string>} RepoGit */
/**
 * A Git checkout to check or update.
 * @typedef {{ id: string, path: string, toplevel: string, status?: undefined, message?: undefined }} Checkout
 */
/**
 * A folder that needs no Git work, with the reason.
 * @typedef {{ id: string, path: string, status: "missing" | "not-git", message: string, toplevel?: undefined }} Skipped
 */
/**
 * @typedef {{
 *   id: string,
 *   path: string,
 *   status: string,
 *   branch?: string | null,
 *   local: string,
 *   localDate: string,
 *   shallow: boolean,
 *   version: string | null,
 *   maps?: boolean,
 *   previous?: string,
 *   remote?: string,
 * }} RepoResult
 */

/** The data folder from the application's environment file, or the default. */
export function configuredRoot(environmentText = "") {
  let value = "";
  for (const line of environmentText.split("\n")) {
    const match = line.match(
      /^\s*(?:export\s+)?DM_COMMAND_TABLE_5ETOOLS_PATH\s*=\s*(.*?)\s*$/,
    );
    if (match) value = match[1].replace(/^(["'])(.*)\1$/, "$2");
  }
  if (!value) return DEFAULT_ROOT;
  const resolved = path.resolve(value);
  if (!SAFE_PATH.test(resolved))
    throw new Error(
      "DM_COMMAND_TABLE_5ETOOLS_PATH must be an absolute path of letters, digits, '.', '_', '-' and '/'.",
    );
  return resolved;
}

/** @param {string} folder @returns {Owner} */
function ownerOf(folder) {
  const info = statSync(folder);
  return { uid: info.uid, gid: info.gid };
}

/**
 * Runs Git in `cwd` as the folder owner, with hooks disabled.
 * @type {GitRunner}
 */
function defaultGit(cwd, args, owner) {
  return new Promise((resolve, reject) => {
    execFile(
      "/usr/bin/git",
      [
        "-c",
        "core.hooksPath=/dev/null",
        "-c",
        "core.fsmonitor=false",
        // The checkouts are read-only mirrors: permission changes (such as a
        // `chmod -R` to make them readable for dmct) are not local edits.
        "-c",
        "core.fileMode=false",
        ...args,
      ],
      {
        cwd,
        timeout: GIT_TIMEOUT_MS,
        killSignal: "SIGKILL",
        maxBuffer: 16 * 1024 * 1024,
        env: {
          PATH: "/usr/sbin:/usr/bin:/sbin:/bin",
          HOME: "/nonexistent",
          LANG: "C.UTF-8",
          GIT_TERMINAL_PROMPT: "0",
          GIT_CONFIG_NOSYSTEM: "1",
        },
        ...(owner && process.getuid?.() === 0 && owner.uid !== 0 ? owner : {}),
      },
      (error, stdout, stderr) => {
        if (error) {
          const message = String(stderr || error.message).trim();
          reject(new Error(message.split("\n").slice(-4).join("\n")));
        } else resolve(String(stdout).trim());
      },
    );
  });
}

/** @param {string} folder */
function freeMb(folder) {
  const info = statfsSync(folder);
  return Math.floor((Number(info.bavail) * Number(info.bsize)) / 1048576);
}

/** @param {string} folder */
function packageVersion(folder) {
  try {
    const file = path.join(folder, "package.json");
    if (statSync(file).size > 1024 * 1024) return null;
    const version = JSON.parse(readFileSync(file, "utf8")).version;
    return typeof version === "string" && version.length <= 40 ? version : null;
  } catch {
    return null;
  }
}

/**
 * Finds the data and token checkouts below `root`.
 * Each entry is either `{ id, path, toplevel }` for a Git checkout or a
 * `{ id, path, status, message }` result that needs no Git work.
 * @param {string} root
 * @param {GitRunner} [git]
 * @returns {Promise<Array<Checkout | Skipped>>}
 */
export async function locate(root, git = defaultGit) {
  /** @param {string} folder */
  const toplevel = async (folder) => {
    try {
      return realpathSync(
        await git(folder, ["rev-parse", "--show-toplevel"], ownerOf(folder)),
      );
    } catch {
      return null;
    }
  };
  /** @type {Array<Checkout | Skipped>} */
  const results = [];
  if (!existsSync(root)) {
    results.push({
      id: "bestiary",
      path: root,
      status: "missing",
      message: `The 5etools data folder ${root} does not exist. Clone https://github.com/5etools-mirror-3/5etools-src there first.`,
    });
    results.push({
      id: "tokens",
      path: path.join(root, "img"),
      status: "missing",
      message: "No token folder, because the data folder is missing.",
    });
    return results;
  }
  const realRoot = realpathSync(root);
  const dataTop = await toplevel(realRoot);
  if (dataTop === realRoot)
    results.push({ id: "bestiary", path: realRoot, toplevel: dataTop });
  else
    results.push({
      id: "bestiary",
      path: realRoot,
      status: "not-git",
      message: `${realRoot} is not a Git checkout, so it cannot be updated from here. Replace it with a clone of https://github.com/5etools-mirror-3/5etools-src.`,
    });

  const images = path.join(realRoot, "img");
  let imagesExist = false;
  try {
    lstatSync(images);
    imagesExist = existsSync(images);
  } catch {
    /* Missing. */
  }
  if (!imagesExist) {
    results.push({
      id: "tokens",
      path: images,
      status: "missing",
      message: `There is no token folder at ${images}. Tokens are downloaded from dnd5e.lamagra.link instead.`,
    });
    return results;
  }
  const realImages = realpathSync(images);
  const imageTop = await toplevel(realImages);
  if (imageTop === realImages)
    results.push({ id: "tokens", path: realImages, toplevel: imageTop });
  else
    results.push({
      id: "tokens",
      path: realImages,
      status: "not-git",
      message: `${realImages} holds plain files, not its own Git checkout, so tokens cannot be updated from here. See "Monster imports from a local 5etools copy" in docs/debian-13-lxc.md to replace it with a sparse clone of 5etools-img.`,
    });
  return results;
}

/**
 * Restores tracked files that differ from the checked-out commit. The
 * checkouts are mirrors of GitHub, and the usual cause is an earlier Git run
 * that was interrupted (timeout, restart or full disk) while writing files,
 * which leaves some empty or partly written. Logs the first changed paths.
 * @param {Checkout} repo
 * @param {RepoGit} run
 * @param {(message: string) => void} log
 */
async function restoreChangedFiles(repo, run, log) {
  const changes = await run(["status", "--porcelain", "--untracked-files=no"]);
  if (!changes) return;
  const lines = changes.split("\n");
  const sample = lines
    .slice(0, 3)
    // Output is trimmed, so the first status column may be gone.
    .map((line) => line.replace(/^\s*\S{1,2}\s+/, ""))
    .join(", ");
  log(
    `Restoring ${lines.length} changed or damaged file${lines.length === 1 ? "" : "s"} in ${repo.toplevel} from GitHub (${sample}${lines.length > 3 ? ", …" : ""})…`,
  );
  await run(["reset", "--hard", "--quiet", "HEAD"]);
  if (await run(["status", "--porcelain", "--untracked-files=no"]))
    throw new Error(
      `${repo.toplevel} still differs from GitHub after restoring it. Check the disk and its permissions, then retry.`,
    );
}

/** @param {Checkout} repo @param {GitRunner} git */
async function upstream(repo, git) {
  const owner = ownerOf(repo.toplevel);
  /** @type {RepoGit} */
  const run = (args) => git(repo.toplevel, args, owner);
  let branch;
  try {
    branch = await run(["symbolic-ref", "--quiet", "--short", "HEAD"]);
  } catch {
    throw new Error(
      "The checkout is not on a branch (detached HEAD), so there is no upstream to compare with.",
    );
  }
  let remote, ref;
  try {
    remote = await run(["config", "--get", `branch.${branch}.remote`]);
    ref = await run(["config", "--get", `branch.${branch}.merge`]);
  } catch {
    throw new Error(`Branch ${branch} has no upstream configured.`);
  }
  if (!/^[A-Za-z0-9._-]+$/.test(remote) || !/^refs\/heads\/[\w./-]+$/.test(ref))
    throw new Error(`Branch ${branch} has an unsupported upstream.`);
  return { run, branch, remote, ref };
}

/** @param {Checkout} repo @param {RepoGit} run */
async function describe(repo, run) {
  const [commit, date, shallow] = await Promise.all([
    run(["rev-parse", "HEAD"]),
    run(["log", "-1", "--format=%cI"]),
    run(["rev-parse", "--is-shallow-repository"]),
  ]);
  return {
    local: commit,
    localDate: date,
    shallow: shallow === "true",
    version: repo.id === "bestiary" ? packageVersion(repo.toplevel) : null,
    ...(repo.id === "tokens"
      ? { maps: existsSync(path.join(repo.toplevel, MAPS_FOLDER)) }
      : {}),
  };
}

/**
 * Compares a checkout with its upstream branch without downloading objects.
 * @param {Checkout} repo
 * @param {GitRunner} [git]
 * @returns {Promise<RepoResult>}
 */
export async function check(repo, git = defaultGit) {
  const { run, branch, remote, ref } = await upstream(repo, git);
  const current = await describe(repo, run);
  const line = await run(["ls-remote", "--exit-code", remote, ref]);
  const remoteCommit = line.split(/\s+/)[0];
  if (!/^[0-9a-f]{40,64}$/.test(remoteCommit))
    throw new Error("The remote returned an unexpected answer.");
  return {
    id: repo.id,
    path: repo.toplevel,
    branch,
    ...current,
    remote: remoteCommit,
    status: remoteCommit === current.local ? "current" : "available",
  };
}

/**
 * Fetches the upstream branch and moves the checkout to it, first restoring
 * tracked files that differ from the current commit. A shallow clone is reset to the fetched
 * commit and its old objects are pruned, so repeated updates do not keep
 * every earlier version on disk.
 * @param {Checkout} repo
 * @param {{ git?: GitRunner, minimumFreeMb: number, log: (message: string) => void }} options
 * @returns {Promise<RepoResult>}
 */
export async function update(repo, { git = defaultGit, minimumFreeMb, log }) {
  const { run, branch, remote, ref } = await upstream(repo, git);
  const before = await describe(repo, run);
  const available = freeMb(repo.toplevel);
  if (available < minimumFreeMb)
    throw new Error(
      `Not enough free disk space: ${available} MiB free on the disk holding ${repo.toplevel}, at least ${minimumFreeMb} MiB needed. Nothing was changed.`,
    );
  await restoreChangedFiles(repo, run, log);
  log(`Fetching ${remote} ${ref} into ${repo.toplevel}…`);
  await run([
    "fetch",
    "--no-tags",
    ...(before.shallow ? ["--depth", "1"] : []),
    remote,
    ref,
  ]);
  const fetched = await run(["rev-parse", "FETCH_HEAD"]);
  let changed = fetched !== before.local;
  if (changed) {
    let fastForward = true;
    try {
      await run(["merge-base", "--is-ancestor", "HEAD", "FETCH_HEAD"]);
    } catch {
      fastForward = false;
    }
    if (fastForward) await run(["merge", "--ff-only", "--quiet", "FETCH_HEAD"]);
    else if (before.shallow)
      await run(["reset", "--hard", "--quiet", "FETCH_HEAD"]);
    else
      throw new Error(
        `Branch ${branch} has commits that are not upstream, so it cannot be fast-forwarded. Nothing was changed.`,
      );
    if (before.shallow) {
      log(`Removing the previous version's objects from ${repo.toplevel}…`);
      await run(["reflog", "expire", "--expire=now", "--all"]);
      await run(["gc", "--prune=now", "--quiet"]);
    }
  }
  const after = await describe(repo, run);
  changed = after.local !== before.local;
  return {
    id: repo.id,
    path: repo.toplevel,
    branch,
    ...after,
    previous: before.local,
    remote: fetched,
    status: changed ? "updated" : "current",
  };
}

/**
 * Adds the adventure maps to a sparse image checkout. A full checkout already
 * has them. Refuses without enough free disk space; restores damaged files.
 * @param {Checkout} repo
 * @param {{ git?: GitRunner, log: (message: string) => void, minimumFreeMb?: number }} options
 * @returns {Promise<RepoResult>}
 */
export async function addMaps(
  repo,
  { git = defaultGit, log, minimumFreeMb = MAPS_MINIMUM_FREE_MB },
) {
  const owner = ownerOf(repo.toplevel);
  /** @type {RepoGit} */
  const run = (args) => git(repo.toplevel, args, owner);
  const before = await describe(repo, run);
  if (before.maps)
    return { id: repo.id, path: repo.toplevel, ...before, status: "current" };
  let sparse = false;
  try {
    sparse = (await run(["config", "--get", "core.sparseCheckout"])) === "true";
  } catch {
    sparse = false;
  }
  if (!sparse)
    throw new Error(
      `${repo.toplevel} is not a sparse checkout and has no ${MAPS_FOLDER} folder, so the maps cannot be added from here.`,
    );
  const available = freeMb(repo.toplevel);
  if (available < minimumFreeMb)
    throw new Error(
      `Not enough free disk space for the adventure maps: ${available} MiB free on the disk holding ${repo.toplevel}, at least ${minimumFreeMb} MiB needed. Nothing was changed.`,
    );
  await restoreChangedFiles(repo, run, log);
  log(
    `Downloading the adventure maps into ${repo.toplevel} (about 2.5 GB; this can take a while)…`,
  );
  await run(["sparse-checkout", "add", MAPS_FOLDER]);
  const after = await describe(repo, run);
  if (!after.maps)
    throw new Error(`Git finished but ${MAPS_FOLDER} is still missing.`);
  return {
    id: repo.id,
    path: repo.toplevel,
    branch: null,
    ...after,
    status: "updated",
    previous: before.local,
    remote: after.local,
  };
}

/**
 * `folder` when it is a real directory below `top` with no symbolic link on
 * the way, else null. `top` must already be a real path.
 * @param {string} folder
 * @param {string} top
 */
export function containedFolder(folder, top) {
  try {
    if (!lstatSync(folder).isDirectory()) return null;
    const real = realpathSync(folder);
    return real === folder && real.startsWith(top + path.sep) ? real : null;
  } catch {
    return null;
  }
}

/**
 * Makes sure the application account can read what Git wrote. The folder must
 * be a real directory inside the checkout: chmod follows a symbolic link given
 * on its command line, so a link committed upstream (or made by the checkout's
 * owner) must never point a root chmod at /etc or /root. chmod runs as the
 * checkout's owner, who already owns everything Git wrote.
 * @param {string} folder
 * @param {string} top
 * @param {Owner | null} account
 * @param {(message: string) => void} log
 * @param {{ owner?: Owner }} [options]
 */
export async function ensureReadable(
  folder,
  top,
  account,
  log,
  { owner = ownerOf(top) } = {},
) {
  if (!account || !existsSync(folder)) return;
  const target = containedFolder(folder, top);
  if (!target) {
    log(
      `Skipping permissions for ${folder}: it is not a plain folder inside ${top}.`,
    );
    return;
  }
  const unreadable = await new Promise((resolve) =>
    execFile(
      "/usr/bin/find",
      [target, "-maxdepth", "4", "!", "-readable", "-print", "-quit"],
      { ...account, timeout: 120000, env: { PATH: "/usr/bin:/bin" } },
      (error, stdout) => resolve(error ? "unknown" : String(stdout).trim()),
    ),
  );
  if (!unreadable) return;
  log(`Making ${target} readable for the application account…`);
  await /** @type {Promise<void>} */ (
    new Promise((resolve, reject) =>
      execFile(
        "/usr/bin/chmod",
        ["-R", "a+rX", "--", target],
        {
          env: { PATH: "/usr/bin:/bin" },
          ...(process.getuid?.() === 0 && owner.uid !== 0 ? owner : {}),
        },
        (error) => (error ? reject(error) : resolve()),
      ),
    )
  );
}

/** @param {string} name @returns {Owner | null} */
function accountId(name) {
  try {
    const entry = readFileSync("/etc/passwd", "utf8")
      .split("\n")
      .map((line) => line.split(":"))
      .find((fields) => fields[0] === name);
    return entry ? { uid: Number(entry[2]), gid: Number(entry[3]) } : null;
  } catch {
    return null;
  }
}

/**
 * Runs `check` or `update` for every repository and prints the results.
 * @param {{ mode: "check" | "update" | "maps", root: string, git?: typeof defaultGit, minimumFreeMb?: number, mapsMinimumFreeMb?: number, account?: { uid: number, gid: number } | null, print?: (line: string) => void }} options
 */
export async function run({
  mode,
  root,
  git = defaultGit,
  minimumFreeMb = 1024,
  mapsMinimumFreeMb = MAPS_MINIMUM_FREE_MB,
  account = null,
  print = (line) => process.stdout.write(line + "\n"),
}) {
  const log = (/** @type {string} */ message) => print(message);
  /** @param {RepoResult | { id: string, path: string, status: string, message: string }} result */
  const report = (result) => print("@@REPO " + JSON.stringify(result));
  let failed = false;
  for (const repo of await locate(root, git)) {
    if (repo.status) {
      report({
        id: repo.id,
        path: repo.path,
        status: repo.status,
        message: repo.message,
      });
      log(repo.message);
      continue;
    }
    const name = repo.id === "bestiary" ? "Bestiary data" : "Tokens and maps";
    try {
      const result =
        mode === "update"
          ? await update(repo, { git, minimumFreeMb, log })
          : mode === "maps" && repo.id === "tokens"
            ? await addMaps(repo, {
                git,
                log,
                minimumFreeMb: mapsMinimumFreeMb,
              })
            : await check(repo, git);
      if (mode === "update") {
        // The data folder holds the bestiary and the adventures.
        const readable =
          repo.id === "bestiary"
            ? path.join(repo.toplevel, "data")
            : path.join(repo.toplevel, "bestiary");
        await ensureReadable(readable, repo.toplevel, account, log);
      }
      if (repo.id === "tokens" && mode !== "check" && result.maps)
        await ensureReadable(
          path.join(repo.toplevel, MAPS_FOLDER),
          repo.toplevel,
          account,
          log,
        );
      report(result);
      log(
        `${name}: ${
          result.status === "current"
            ? "up to date"
            : result.status === "updated"
              ? mode === "maps"
                ? "adventure maps added"
                : `updated ${/** @type {string} */ (result.previous).slice(0, 10)} → ${result.local.slice(0, 10)}`
              : `update available (${result.local.slice(0, 10)} → ${/** @type {string} */ (result.remote).slice(0, 10)})`
        }.`,
      );
    } catch (error) {
      failed = true;
      const message = error instanceof Error ? error.message : String(error);
      report({ id: repo.id, path: repo.toplevel, status: "error", message });
      log(`${name}: ${message}`);
    }
  }
  return failed ? 1 : 0;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  if (process.getuid?.() !== 0)
    throw new Error("The 5etools updater must run as root.");
  const mode = /** @type {"check" | "update" | "maps"} */ (process.argv[2]);
  if (process.argv.length !== 3 || !["check", "update", "maps"].includes(mode))
    throw new Error("Usage: update-5etools.mjs check|update|maps");
  process.umask(0o022);
  let environment = "";
  try {
    environment = readFileSync("/etc/dm-command-table.env", "utf8");
  } catch {
    /* Use the default folder. */
  }
  const minimum = Number(process.env.DMCT_5ETOOLS_MIN_FREE_MB || 1024);
  process.exitCode = await run({
    mode,
    root: configuredRoot(environment),
    minimumFreeMb: Number.isFinite(minimum) && minimum >= 0 ? minimum : 1024,
    account: accountId("dmct"),
  });
}
