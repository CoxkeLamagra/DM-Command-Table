import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync, spawn } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  configuredRoot,
  containedFolder,
  DEFAULT_ROOT,
  ensureReadable,
  run,
} from "../deploy/debian-13/update-5etools.mjs";
import { createUpdateBroker } from "../deploy/debian-13/update-broker.mjs";

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "t",
      GIT_AUTHOR_EMAIL: "t@example.invalid",
      GIT_COMMITTER_NAME: "t",
      GIT_COMMITTER_EMAIL: "t@example.invalid",
      GIT_CONFIG_NOSYSTEM: "1",
      HOME: "/nonexistent",
    },
  }).trim();

function upstream(
  directory: string,
  name: string,
  files: Record<string, string>,
) {
  const work = path.join(directory, `${name}-work`);
  mkdirSync(work);
  git(work, "init", "-q", "-b", "main");
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(work, file)), { recursive: true });
    writeFileSync(path.join(work, file), content);
  }
  git(work, "add", ".");
  git(work, "commit", "-q", "-m", "first");
  return work;
}

function commit(work: string, file: string, content: string) {
  writeFileSync(path.join(work, file), content);
  git(work, "commit", "-q", "-am", "next");
  return git(work, "rev-parse", "HEAD");
}

async function collect(options: {
  mode: "check" | "update" | "maps";
  root: string;
  minimumFreeMb: number;
  mapsMinimumFreeMb?: number;
}) {
  const lines: string[] = [];
  const code = await run({
    ...options,
    print: (line: string) => lines.push(line),
  });
  const repositories = Object.fromEntries(
    lines
      .filter((line) => line.startsWith("@@REPO "))
      .map((line) => JSON.parse(line.slice(7)))
      .map((value) => [value.id, value]),
  );
  return { code, lines, repositories };
}

test("configured root comes from the environment file and rejects unsafe paths", () => {
  assert.equal(configuredRoot(""), DEFAULT_ROOT);
  assert.equal(
    configuredRoot("A=1\nDM_COMMAND_TABLE_5ETOOLS_PATH='/srv/5etools'\n"),
    "/srv/5etools",
  );
  assert.throws(() =>
    configuredRoot("DM_COMMAND_TABLE_5ETOOLS_PATH=/srv/$(id)\n"),
  );
});

test("checks and updates shallow data and a separate sparse token checkout", async () => {
  const directory = mkdtempSync(path.join(tmpdir(), "dmct-5etools-"));
  try {
    const data = upstream(directory, "data", {
      "package.json": JSON.stringify({ version: "2.1.0" }),
      "data/bestiary/index.json": "{}",
    });
    const images = upstream(directory, "img", {
      "bestiary/tokens/MM/Goblin.webp": "a",
      "items/sword.webp": "b",
    });
    const root = path.join(directory, "5etools-src");
    git(directory, "clone", "-q", "--depth", "1", `file://${data}`, root);
    const imageClone = path.join(directory, "5etools-img");
    git(
      directory,
      "clone",
      "-q",
      "--depth",
      "1",
      "--sparse",
      `file://${images}`,
      imageClone,
    );
    git(imageClone, "sparse-checkout", "set", "bestiary/tokens");
    symlinkSync(imageClone, path.join(root, "img"));

    let result = await collect({ mode: "check", root, minimumFreeMb: 0 });
    assert.equal(result.code, 0);
    assert.equal(result.repositories.bestiary.status, "current");
    assert.equal(result.repositories.bestiary.version, "2.1.0");
    assert.equal(result.repositories.tokens.status, "current");
    assert.equal(result.repositories.tokens.path, imageClone);

    writeFileSync(
      path.join(data, "package.json"),
      JSON.stringify({ version: "2.2.0" }),
    );
    const dataHead = commit(data, "data/bestiary/index.json", '{"a":1}');
    const imageHead = commit(images, "bestiary/tokens/MM/Goblin.webp", "c");

    result = await collect({ mode: "check", root, minimumFreeMb: 0 });
    assert.equal(result.repositories.bestiary.status, "available");
    assert.equal(result.repositories.bestiary.remote, dataHead);
    assert.equal(result.repositories.tokens.status, "available");
    // A check does not download anything.
    assert.equal(
      readFileSync(path.join(root, "data/bestiary/index.json"), "utf8"),
      "{}",
    );

    result = await collect({ mode: "update", root, minimumFreeMb: 0 });
    assert.equal(result.code, 0, result.lines.join("\n"));
    assert.equal(result.repositories.bestiary.status, "updated");
    assert.equal(result.repositories.bestiary.local, dataHead);
    assert.equal(result.repositories.bestiary.version, "2.2.0");
    assert.equal(result.repositories.tokens.status, "updated");
    assert.equal(result.repositories.tokens.local, imageHead);
    assert.equal(
      readFileSync(path.join(root, "data/bestiary/index.json"), "utf8"),
      '{"a":1}',
    );
    assert.equal(
      readFileSync(
        path.join(imageClone, "bestiary/tokens/MM/Goblin.webp"),
        "utf8",
      ),
      "c",
    );
    // The sparse checkout stays sparse and the clone stays shallow.
    assert.throws(() =>
      readFileSync(path.join(imageClone, "items/sword.webp")),
    );
    assert.equal(git(root, "rev-parse", "--is-shallow-repository"), "true");

    result = await collect({ mode: "update", root, minimumFreeMb: 0 });
    assert.equal(result.repositories.bestiary.status, "current");
    assert.equal(result.repositories.tokens.status, "current");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("adds the adventure maps to a sparse image checkout on request", async () => {
  const directory = mkdtempSync(path.join(tmpdir(), "dmct-5etools-"));
  try {
    const data = upstream(directory, "data", {
      "package.json": JSON.stringify({ version: "2.1.0" }),
      "data/bestiary/index.json": "{}",
    });
    const images = upstream(directory, "img", {
      "bestiary/tokens/MM/Goblin.webp": "a",
      "adventure/DDE/map.webp": "m",
      "items/sword.webp": "b",
    });
    const root = path.join(directory, "5etools-src");
    git(directory, "clone", "-q", "--depth", "1", `file://${data}`, root);
    const imageClone = path.join(directory, "5etools-img");
    git(
      directory,
      "clone",
      "-q",
      "--depth",
      "1",
      "--sparse",
      `file://${images}`,
      imageClone,
    );
    git(imageClone, "sparse-checkout", "set", "bestiary/tokens");
    symlinkSync(imageClone, path.join(root, "img"));

    let result = await collect({ mode: "check", root, minimumFreeMb: 0 });
    assert.equal(result.repositories.tokens.maps, false);
    // Permission changes (a `chmod -R` for the dmct account) are not edits.
    chmodSync(path.join(imageClone, "bestiary/tokens/MM/Goblin.webp"), 0o755);
    // An earlier interrupted job left a token empty: the download restores it.
    writeFileSync(path.join(imageClone, "bestiary/tokens/MM/Goblin.webp"), "");

    // Not enough disk space: nothing changes.
    result = await collect({
      mode: "maps",
      root,
      minimumFreeMb: 0,
      mapsMinimumFreeMb: Number.MAX_SAFE_INTEGER,
    });
    assert.equal(result.code, 1);
    assert.match(result.repositories.tokens.message, /free disk space/);
    assert.throws(() =>
      readFileSync(path.join(imageClone, "adventure/DDE/map.webp")),
    );

    result = await collect({
      mode: "maps",
      root,
      minimumFreeMb: 0,
      mapsMinimumFreeMb: 0,
    });
    assert.equal(result.code, 0, result.lines.join("\n"));
    assert.equal(result.repositories.bestiary.status, "current");
    assert.equal(result.repositories.tokens.status, "updated");
    assert.equal(result.repositories.tokens.maps, true);
    assert.equal(
      readFileSync(path.join(imageClone, "adventure/DDE/map.webp"), "utf8"),
      "m",
    );
    assert.equal(
      readFileSync(
        path.join(imageClone, "bestiary/tokens/MM/Goblin.webp"),
        "utf8",
      ),
      "a",
    );
    // Only the maps were added, and updates keep them.
    assert.throws(() =>
      readFileSync(path.join(imageClone, "items/sword.webp")),
    );
    commit(images, "adventure/DDE/map.webp", "n");
    result = await collect({ mode: "update", root, minimumFreeMb: 0 });
    assert.equal(result.repositories.tokens.status, "updated");
    assert.equal(result.repositories.tokens.maps, true);
    assert.equal(
      readFileSync(path.join(imageClone, "adventure/DDE/map.webp"), "utf8"),
      "n",
    );
    result = await collect({
      mode: "maps",
      root,
      minimumFreeMb: 0,
      mapsMinimumFreeMb: 0,
    });
    assert.equal(result.repositories.tokens.status, "current");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("reports plain token files, local changes and low disk space without changing anything", async () => {
  const directory = mkdtempSync(path.join(tmpdir(), "dmct-5etools-"));
  try {
    const data = upstream(directory, "data", {
      "data/bestiary/index.json": "{}",
    });
    const root = path.join(directory, "5etools-src");
    git(directory, "clone", "-q", `file://${data}`, root);
    mkdirSync(path.join(root, "img/bestiary/tokens"), { recursive: true });
    commit(data, "data/bestiary/index.json", '{"b":2}');

    let result = await collect({ mode: "check", root, minimumFreeMb: 0 });
    assert.equal(result.repositories.bestiary.status, "available");
    assert.equal(result.repositories.tokens.status, "not-git");
    assert.match(result.repositories.tokens.message, /plain files/);

    result = await collect({ mode: "update", root, minimumFreeMb: 1e9 });
    assert.equal(result.code, 1);
    assert.equal(result.repositories.bestiary.status, "error");
    assert.match(result.repositories.bestiary.message, /free disk space/);

    // A damaged mirror file (an interrupted write) is restored, then updated.
    writeFileSync(path.join(root, "data/bestiary/index.json"), "");
    result = await collect({ mode: "update", root, minimumFreeMb: 0 });
    assert.equal(result.code, 0, result.lines.join("\n"));
    assert.match(
      result.lines.join("\n"),
      /Restoring 1 changed or damaged file .*\(data\/bestiary\/index\.json\)/,
    );
    assert.equal(result.repositories.bestiary.status, "updated");
    assert.equal(
      readFileSync(path.join(root, "data/bestiary/index.json"), "utf8"),
      '{"b":2}',
    );

    const missing = await collect({
      mode: "check",
      root: path.join(directory, "absent"),
      minimumFreeMb: 0,
    });
    assert.equal(missing.repositories.bestiary.status, "missing");
    assert.equal(missing.repositories.tokens.status, "missing");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("broker runs fixed 5etools jobs, validates their results and rejects other input", async () => {
  const directory = mkdtempSync(path.join(tmpdir(), "dmct-catalogue-"));
  const modes: string[] = [];
  const broker = createUpdateBroker({
    socketPath: path.join(directory, "control.sock"),
    statePath: path.join(directory, "latest.json"),
    launchCatalogue: (mode) => {
      modes.push(mode);
      return spawn(
        process.execPath,
        [
          "-e",
          `console.log("checking"); console.log("@@REPO " + JSON.stringify({id:"bestiary",status:"available",local:"a".repeat(40),remote:"b".repeat(40),extra:"x"})); console.log("@@REPO " + JSON.stringify({id:"evil",status:"current"})); setTimeout(()=>process.exit(0),50)`,
        ],
        { stdio: ["ignore", "pipe", "pipe"] },
      );
    },
  });
  try {
    assert.deepEqual(broker.handle({ action: "status" }).catalogue, {
      job: null,
      features: ["maps"],
    });
    assert.throws(() => broker.handle({ action: "catalogue-check" }));
    assert.throws(() =>
      broker.handle({ action: "catalogue-check", actor: "a", path: "/" }),
    );
    assert.throws(() =>
      broker.handle({ action: "catalogue-update", actor: "../x" }),
    );
    const first = broker.handle({ action: "catalogue-check", actor: "admin" });
    broker.handle({ action: "catalogue-update", actor: "admin" });
    assert.deepEqual(modes, ["check"]);
    let job = first.catalogue.job;
    for (let i = 0; i < 100 && job?.status === "running"; i++) {
      await new Promise((resolve) => setTimeout(resolve, 20));
      job = broker.handle({ action: "status" }).catalogue.job;
    }
    assert.equal(job?.status, "succeeded");
    assert.equal(job?.log, "checking\n");
    assert.equal(job?.checked.length, 1);
    assert.equal(job?.checked[0].id, "bestiary");
    assert.equal(job?.checked[0].status, "available");
    assert.equal("extra" in job!.checked[0], false);
    // The application update job is separate.
    assert.equal(broker.handle({ action: "status" }).job, null);
    assert.equal(
      JSON.parse(readFileSync(path.join(directory, "catalogue.json"), "utf8"))
        .status,
      "succeeded",
    );
    // Adding the maps is its own fixed job.
    job = broker.handle({ action: "catalogue-maps", actor: "admin" }).catalogue
      .job;
    assert.deepEqual(modes, ["check", "maps"]);
    assert.equal(job?.mode, "maps");
    for (let i = 0; i < 100 && job?.status === "running"; i++) {
      await new Promise((resolve) => setTimeout(resolve, 20));
      job = broker.handle({ action: "status" }).catalogue.job;
    }
    assert.equal(job?.status, "succeeded");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("the root chmod never follows a symbolic link out of the checkout", async () => {
  const directory = mkdtempSync(path.join(tmpdir(), "dmct-readable-"));
  try {
    const top = path.join(directory, "img");
    const outside = path.join(directory, "secret");
    mkdirSync(path.join(top, "bestiary"), { recursive: true });
    mkdirSync(path.join(top, "real", "nested"), { recursive: true });
    mkdirSync(outside);
    chmodSync(outside, 0o700);
    symlinkSync(outside, path.join(top, "adventure"));
    symlinkSync(path.join(top, "real"), path.join(top, "linked"));

    assert.equal(
      containedFolder(path.join(top, "bestiary"), top),
      path.join(top, "bestiary"),
    );
    assert.equal(containedFolder(path.join(top, "adventure"), top), null);
    // A link inside the checkout is refused too: only plain folders.
    assert.equal(
      containedFolder(path.join(top, "linked", "nested"), top),
      null,
    );
    assert.equal(containedFolder(top, top), null);
    assert.equal(containedFolder(path.join(top, "missing"), top), null);

    const lines: string[] = [];
    await ensureReadable(
      path.join(top, "adventure"),
      top,
      { uid: process.getuid!(), gid: process.getgid!() },
      (line: string) => lines.push(line),
    );
    assert.match(lines.join("\n"), /Skipping permissions/);
    assert.equal(
      (await import("node:fs")).statSync(outside).mode & 0o777,
      0o700,
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
