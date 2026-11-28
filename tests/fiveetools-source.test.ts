import assert from "node:assert/strict";
import test from "node:test";
import {
  cpSync,
  mkdtempSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  fiveEToolsRoot,
  localCatalogueStatus,
  readLocalCatalogueImage,
  resetLocalCatalogue,
  searchLocalCatalogue,
} from "../server/bestiary/fiveetools-source.ts";
import { parseCatalogueEntries } from "../features/bestiary/local-catalogue.ts";

const fixture = path.resolve("tests/fixtures/5etools-src");

test("the local 5etools path defaults to /opt/5etools-src and can be configured", () => {
  assert.equal(fiveEToolsRoot({}), "/opt/5etools-src");
  assert.equal(
    fiveEToolsRoot({ DM_COMMAND_TABLE_5ETOOLS_PATH: "/srv/5e" }),
    "/srv/5e",
  );
});

test("a missing local copy reports unavailable instead of failing", async () => {
  resetLocalCatalogue();
  const missing = path.join(tmpdir(), "dmct-no-5etools-here");
  assert.deepEqual(await localCatalogueStatus(missing), {
    available: false,
    monsters: 0,
  });
  assert.deepEqual(await searchLocalCatalogue("drake", missing), {
    available: false,
    monster: [],
  });
});

test("local search indexes every readable book, skips broken files and returns raw records", async () => {
  resetLocalCatalogue();
  assert.deepEqual(await localCatalogueStatus(fixture), {
    available: true,
    monsters: 2,
  });
  assert.deepEqual((await searchLocalCatalogue("d", fixture)).monster, []);
  const result = await searchLocalCatalogue(" DRAKE ", fixture);
  assert.equal(result.available, true);
  const monsters = parseCatalogueEntries(result.monster);
  assert.deepEqual(
    monsters.map((item) => [item.name, item.source, item.hp?.average]),
    [["Offline drake", "LOCAL", 42]],
  );
  assert.equal(
    (await searchLocalCatalogue("local", fixture)).monster.length,
    2,
  );
});

test("the index is rebuilt when data/bestiary/index.json changes", async () => {
  resetLocalCatalogue();
  const root = mkdtempSync(path.join(tmpdir(), "dmct-5etools-"));
  try {
    cpSync(fixture, root, { recursive: true });
    assert.equal((await localCatalogueStatus(root)).monsters, 2);
    const bestiary = path.join(root, "data", "bestiary");
    writeFileSync(
      path.join(bestiary, "bestiary-new.json"),
      JSON.stringify({ monster: [{ name: "Fresh imp", source: "NEW" }] }),
    );
    writeFileSync(
      path.join(bestiary, "index.json"),
      JSON.stringify({
        LOCAL: "bestiary-local.json",
        NEW: "bestiary-new.json",
      }),
    );
    const later = new Date(Date.now() + 5000);
    utimesSync(path.join(bestiary, "index.json"), later, later);
    assert.equal((await localCatalogueStatus(root)).monsters, 3);
    assert.equal((await searchLocalCatalogue("imp", root)).monster.length, 1);
  } finally {
    rmSync(root, { recursive: true, force: true });
    resetLocalCatalogue();
  }
});

test("local images are served only from the img folder", async () => {
  const image = await readLocalCatalogueImage(
    "bestiary/tokens/LOCAL/Offline drake.webp",
    fixture,
  );
  assert.equal(image?.type, "image/webp");
  assert.ok(image && image.bytes.length > 0);
  assert.equal(
    await readLocalCatalogueImage(
      "bestiary/tokens/LOCAL/Missing.webp",
      fixture,
    ),
    null,
  );
  for (const bad of [
    "",
    "../data/bestiary/index.json",
    "bestiary/../../data/x.png",
    "/etc/passwd.png",
    "bestiary\\tokens\\x.png",
    "bestiary/tokens/LOCAL/index.json",
  ])
    await assert.rejects(
      readLocalCatalogueImage(bad, fixture),
      /Invalid catalogue image path/,
    );
});
