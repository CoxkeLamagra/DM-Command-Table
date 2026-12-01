import assert from "node:assert/strict";
import test from "node:test";
import { consumeRateLimit } from "../server/security/rate-limit.ts";
import { sanitizeRichText } from "../server/security/sanitize-rich-text.ts";
import { richTextToPlainText } from "../domain/rich-text-plain.ts";
import { rejectCrossOrigin } from "../server/http/origin.ts";
import { DatabaseSync } from "node:sqlite";
import { runMigrations } from "../db/migrations.ts";
import { consumePersistentRateLimit } from "../server/security/sqlite-rate-limit.ts";
import { apiError, jsonBody } from "../server/http/http.ts";

test("rate limits reset after their window", () => {
  assert.deepEqual(consumeRateLimit("test-limit", 2, 1_000, 1_000), {
    allowed: true,
  });
  assert.deepEqual(consumeRateLimit("test-limit", 2, 1_000, 1_100), {
    allowed: true,
  });
  assert.deepEqual(consumeRateLimit("test-limit", 2, 1_000, 1_200), {
    allowed: false,
    retryAfterSeconds: 1,
  });
  assert.deepEqual(consumeRateLimit("test-limit", 2, 1_000, 2_001), {
    allowed: true,
  });
});

test("server-side rich text sanitization keeps formatting and removes executable markup", () => {
  const safe = sanitizeRichText(
    '<p onclick="alert(1)"><strong>Hello</strong><script>alert(1)</script><span style="color:#ff0000;position:fixed">world</span></p>',
  );
  assert.match(safe, /<strong>Hello<\/strong>/);
  assert.match(safe, /color:\s*#ff0000/);
  assert.doesNotMatch(safe, /script|onclick|position/i);
});

test("rich text keeps headings, read-aloud boxes and figures without attributes", () => {
  const html =
    '<h2 onclick="x()">Area 1</h2><h3 style="position:fixed">Hook</h3>' +
    '<blockquote class="x"><p>Cold air.</p></blockquote>' +
    '<figure><img src="/api/screenshots/00000000-0000-4000-8000-00000000000a" alt="Map"><figcaption>Map</figcaption></figure>' +
    "<h1>Dropped tag</h1>";
  assert.equal(
    sanitizeRichText(html),
    "<h2>Area 1</h2><h3>Hook</h3><blockquote><p>Cold air.</p></blockquote>" +
      '<figure><img src="/api/screenshots/00000000-0000-4000-8000-00000000000a" alt="Map" /><figcaption>Map</figcaption></figure>' +
      "Dropped tag",
  );
  assert.equal(
    richTextToPlainText(html),
    "Area 1\nHook\nCold air.\nMap\nDropped tag",
  );
});

test("origin checks retain host validation behind a TLS-terminating proxy", () => {
  const previous = process.env.DM_COMMAND_TABLE_TRUST_PROXY;
  process.env.DM_COMMAND_TABLE_TRUST_PROXY = "true";
  const valid = new Request("http://internal/api/campaigns", {
    headers: {
      origin: "https://dm.example.test",
      "x-forwarded-host": "dm.example.test",
      "x-forwarded-proto": "https",
    },
  });
  assert.equal(rejectCrossOrigin(valid), null);

  const translatedScheme = new Request("http://internal/api/campaigns", {
    headers: {
      origin: "https://dm.example.test",
      host: "dm.example.test",
      "x-forwarded-proto": "http",
    },
  });
  assert.equal(rejectCrossOrigin(translatedScheme), null);

  const wrongHost = new Request("http://internal/api/campaigns", {
    headers: {
      origin: "https://evil.example.test",
      "x-forwarded-host": "dm.example.test",
      "x-forwarded-proto": "https",
    },
  });
  assert.equal(rejectCrossOrigin(wrongHost)?.status, 403);

  const wrongPort = new Request("http://internal/api/campaigns", {
    headers: {
      origin: "https://dm.example.test:444",
      host: "dm.example.test",
    },
  });
  assert.equal(rejectCrossOrigin(wrongPort)?.status, 403);

  process.env.DM_COMMAND_TABLE_TRUST_PROXY = "false";
  assert.equal(rejectCrossOrigin(valid)?.status, 403);
  if (previous === undefined) delete process.env.DM_COMMAND_TABLE_TRUST_PROXY;
  else process.env.DM_COMMAND_TABLE_TRUST_PROXY = previous;
});

test("persistent rate limits survive independent calls and reset", () => {
  const database = new DatabaseSync(":memory:");
  runMigrations(database);
  assert.deepEqual(
    consumePersistentRateLimit(database, "login:test", 1, 1_000, 1_000),
    { allowed: true },
  );
  assert.deepEqual(
    consumePersistentRateLimit(database, "login:test", 1, 1_000, 1_100),
    {
      allowed: false,
      retryAfterSeconds: 1,
    },
  );
  assert.deepEqual(
    consumePersistentRateLimit(database, "login:test", 1, 1_000, 2_001),
    { allowed: true },
  );
  database.close();
});

test("JSON request bodies are rejected before exceeding their configured limit", async () => {
  const request = new Request("https://dm.example.test/api", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ value: "x".repeat(100) }),
  });
  const response = apiError(
    await jsonBody(request, 32).then(
      () => null,
      (error) => error,
    ),
  );
  assert.equal(response.status, 413);
});

test("multipart readers enforce actual streamed bytes despite a misleading length", async () => {
  const { boundedRequestBytes } = await import("../server/http/http.ts");
  const request = new Request("https://dm.example.test/upload", {
    method: "POST",
    headers: {
      "content-type": "multipart/form-data; boundary=test",
      "content-length": "1",
    },
    body: "x".repeat(100),
  });
  await assert.rejects(() => boundedRequestBytes(request, 32), {
    name: "RequestTooLargeError",
  });
});

test("denied auth attempts and rotating usernames cannot exhaust the shared login budget", async () => {
  const { consumeAuthRateLimit } =
    await import("../server/security/auth-rate-limit.ts");
  const database = new DatabaseSync(":memory:");
  runMigrations(database);
  try {
    for (let attempt = 0; attempt < 10; attempt++)
      assert.equal(
        consumeAuthRateLimit(database, "login", "attacker", " Missing ", 1000)
          .allowed,
        true,
      );
    for (let attempt = 0; attempt < 300; attempt++)
      assert.equal(
        consumeAuthRateLimit(database, "login", "attacker", "missing", 1000)
          .allowed,
        false,
      );
    assert.equal(
      (
        database
          .prepare(
            "SELECT count FROM security_rate_limits WHERE key = 'auth:login:global'",
          )
          .get() as { count: number }
      ).count,
      10,
    );
    for (let attempt = 0; attempt < 20; attempt++)
      assert.equal(
        consumeAuthRateLimit(
          database,
          "login",
          "attacker",
          `rotated-${attempt}`,
          1000,
        ).allowed,
        true,
      );
    for (let attempt = 20; attempt < 320; attempt++)
      assert.equal(
        consumeAuthRateLimit(
          database,
          "login",
          "attacker",
          `rotated-${attempt}`,
          1000,
        ).allowed,
        false,
      );
    assert.equal(
      (
        database
          .prepare(
            "SELECT count FROM security_rate_limits WHERE key = 'auth:login:global'",
          )
          .get() as { count: number }
      ).count,
      30,
    );
    assert.equal(
      (
        database
          .prepare("SELECT COUNT(*) AS count FROM security_rate_limits")
          .get() as { count: number }
      ).count,
      23,
    );
    assert.equal(
      consumeAuthRateLimit(
        database,
        "login",
        "other-client",
        "valid-user",
        1000,
      ).allowed,
      true,
    );
    assert.equal(
      consumeAuthRateLimit(database, "login", "attacker", "missing", 901001)
        .allowed,
      true,
    );
  } finally {
    database.close();
  }
});

test("registration limits and shared rejection do not charge other auth buckets", async () => {
  const { consumeAuthRateLimit } =
    await import("../server/security/auth-rate-limit.ts");
  const database = new DatabaseSync(":memory:");
  runMigrations(database);
  try {
    for (let attempt = 0; attempt < 30; attempt++)
      assert.equal(
        consumeAuthRateLimit(
          database,
          "register",
          `source-${attempt}`,
          "new-user",
          1000,
        ).allowed,
        true,
      );
    const denied = consumeAuthRateLimit(
      database,
      "register",
      "other-source",
      "other-user",
      1000,
    );
    assert.deepEqual(denied, { allowed: false, retryAfterSeconds: 3600 });
    assert.equal(
      database
        .prepare(
          "SELECT count FROM security_rate_limits WHERE key = 'auth:register:source:other-source'",
        )
        .get(),
      undefined,
    );
    assert.equal(
      consumeAuthRateLimit(
        database,
        "login",
        "other-source",
        "existing-user",
        1000,
      ).allowed,
      true,
    );
    assert.equal(
      consumeAuthRateLimit(
        database,
        "register",
        "other-source",
        "other-user",
        3601001,
      ).allowed,
      true,
    );
  } finally {
    database.close();
  }
});

test("authentication work is bounded and releases capacity after success or failure", async () => {
  const { withAuthWork } =
    await import("../server/security/auth-rate-limit.ts");
  const releases: (() => void)[] = [];
  const running = Array.from({ length: 4 }, () =>
    withAuthWork(() => new Promise<void>((resolve) => releases.push(resolve))),
  );
  await assert.rejects(() => withAuthWork(async () => "overflow"), {
    status: 503,
  });
  releases.forEach((release) => release());
  await Promise.all(running);
  assert.equal(await withAuthWork(async () => "success"), "success");
  await assert.rejects(
    () =>
      withAuthWork(async () => {
        throw new Error("operation failed");
      }),
    /operation failed/,
  );
  assert.equal(await withAuthWork(async () => "recovered"), "recovered");
});

test("origin checks reject cross-site requests without Origin and non-web or malformed origins", () => {
  const cases: Record<string, string>[] = [
    { host: "local", "sec-fetch-site": "cross-site" },
    { host: "local", origin: "ftp://local" },
    { host: "local", origin: "https://user:pass@local" },
    { host: "local", origin: "https://local/path" },
  ];
  for (const headers of cases)
    assert.equal(
      rejectCrossOrigin(
        new Request("http://local/api/auth", { method: "POST", headers }),
      )?.status,
      403,
    );
  assert.equal(
    rejectCrossOrigin(
      new Request("http://local/api/auth", {
        method: "POST",
        headers: { host: "local" },
      }),
    ),
    null,
  );
});
