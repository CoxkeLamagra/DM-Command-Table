import assert from "node:assert/strict";
import test from "node:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { apiRoutes } from "../server/api/routes.ts";

// Checks that every API call the interface makes reaches a server route that
// accepts its method, and that every catch-all route has a caller. The calls
// are read from the source: each string or template literal starting with
// `/api/` in features/, components/, lib/ and app/ (outside app/api). When the
// literal is the first argument of `requestJson` or `fetch`, the method comes
// from the second: `json("POST", …)` or `{ method: "POST" }`, otherwise GET.
// Anywhere else (links, image addresses, read-only helpers) it is a GET.
// Template parts typed as a union of string literals (for example
// `"players" | "monsters"`) are expanded; any other part is a path parameter.

const root = path.resolve(".");
const methods = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
type Method = (typeof methods)[number];
const PARAM = "\u0000param";

type ClientCall = { method: Method; path: string[]; where: string };

function sourceFiles(directory: string): string[] {
  const absolute = path.join(root, directory);
  return readdirSync(absolute).flatMap((name) => {
    const file = path.join(absolute, name);
    const relative = path.relative(root, file);
    if (statSync(file).isDirectory())
      return relative === path.join("app", "api") ? [] : sourceFiles(relative);
    return /\.tsx?$/.test(name) && !name.endsWith(".d.ts") ? [file] : [];
  });
}

function clientCalls(): ClientCall[] {
  const files = ["features", "components", "lib", "app"].flatMap(sourceFiles);
  const config = ts.getParsedCommandLineOfConfigFile(
    path.join(root, "tsconfig.json"),
    {},
    { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => {} },
  );
  assert.ok(config, "tsconfig.json could not be read");
  const program = ts.createProgram(files, {
    ...config.options,
    incremental: false,
    noEmit: true,
  });
  const checker = program.getTypeChecker();
  const calls: ClientCall[] = [];

  /** Possible values of a template part: literal strings, or a parameter. */
  function partValues(expression: ts.Expression): string[] {
    const type = checker.getTypeAtLocation(expression);
    const members = type.isUnion() ? type.types : [type];
    return members.every((member) => member.isStringLiteral())
      ? members.map((member) => (member as ts.StringLiteralType).value)
      : [PARAM];
  }

  /** Every concrete text of a literal, with parameters as PARAM. */
  function literalTexts(node: ts.StringLiteralLike | ts.TemplateExpression) {
    if (!ts.isTemplateExpression(node)) return [node.text];
    let texts = [node.head.text];
    for (const span of node.templateSpans) {
      const values = partValues(span.expression);
      texts = texts.flatMap((text) =>
        values.map((value) => text + value + span.literal.text),
      );
    }
    return texts;
  }

  function methodOf(node: ts.Node, file: ts.SourceFile): Method {
    let child = node;
    let parent = node.parent;
    while (
      parent &&
      (ts.isParenthesizedExpression(parent) ||
        ts.isAsExpression(parent) ||
        ts.isSatisfiesExpression(parent))
    ) {
      child = parent;
      parent = parent.parent;
    }
    if (
      !parent ||
      !(ts.isCallExpression(parent) || ts.isNewExpression(parent)) ||
      parent.arguments?.[0] !== child
    )
      return "GET";
    // Only requestJson and fetch take a RequestInit; other helpers that
    // receive an API path (such as the 5etools catalogue `get`) only read.
    const callee = parent.expression;
    if (
      !ts.isIdentifier(callee) ||
      !["requestJson", "fetch"].includes(callee.text)
    )
      return "GET";
    const init = parent.arguments[1];
    if (!init) return "GET";
    const method = initMethod(init, file);
    const where = location(node, file);
    assert.ok(
      method && (methods as readonly string[]).includes(method.toUpperCase()),
      `${where}: the HTTP method of this API call could not be read. Pass json("METHOD", body) or { method: "METHOD" } as the second argument.`,
    );
    return method.toUpperCase() as Method;
  }

  /** The method an init argument sets, or undefined when it cannot be read. */
  function initMethod(
    init: ts.Expression,
    file: ts.SourceFile,
  ): string | undefined {
    if (
      ts.isCallExpression(init) &&
      ts.isIdentifier(init.expression) &&
      init.expression.text === "json"
    ) {
      const [method] = init.arguments;
      return method && ts.isStringLiteralLike(method) ? method.text : undefined;
    }
    if (!ts.isObjectLiteralExpression(init)) return undefined;
    let method: string | undefined = "GET";
    for (const item of init.properties) {
      if (ts.isPropertyAssignment(item) && item.name.getText(file) === "method")
        return ts.isStringLiteralLike(item.initializer)
          ? item.initializer.text
          : undefined;
      if (ts.isSpreadAssignment(item))
        method = initMethod(item.expression, file);
    }
    return method;
  }

  function location(node: ts.Node, file: ts.SourceFile) {
    const { line } = file.getLineAndCharacterOfPosition(node.getStart(file));
    return `${path.relative(root, file.fileName)}:${line + 1}`;
  }

  for (const file of program.getSourceFiles()) {
    if (!files.includes(path.resolve(file.fileName))) continue;
    const visit = (node: ts.Node) => {
      if (
        (ts.isStringLiteralLike(node) || ts.isTemplateExpression(node)) &&
        !ts.isImportDeclaration(node.parent) &&
        !ts.isExportDeclaration(node.parent)
      ) {
        const head = ts.isTemplateExpression(node) ? node.head.text : node.text;
        if (head.startsWith("/api/")) {
          const method = methodOf(node, file);
          for (const text of literalTexts(node)) {
            const pathname = text.split(/[?#]/)[0];
            calls.push({
              method,
              path: pathname.slice("/api/".length).split("/"),
              where: location(node, file),
            });
          }
          return;
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(file);
  }
  return calls;
}

/** Routes served by their own `app/api/**\/route.ts`, ahead of the catch-all. */
function dedicatedRoutes() {
  const routes: { path: string[]; methods: Set<string> }[] = [];
  const walk = (directory: string, parts: string[]) => {
    for (const name of readdirSync(directory)) {
      const file = path.join(directory, name);
      if (statSync(file).isDirectory()) {
        if (!name.startsWith("[...")) walk(file, [...parts, name]);
      } else if (name === "route.ts") {
        const source = readFileSync(file, "utf8");
        const exported = new Set(
          [
            ...source.matchAll(
              /export\s+(?:const|(?:async\s+)?function)\s+(GET|POST|PUT|PATCH|DELETE)\b/g,
            ),
          ].map((match) => match[1]),
        );
        routes.push({ path: parts, methods: exported });
      }
    }
  };
  walk(path.join(root, "app", "api"), []);
  return routes;
}

const calls = clientCalls();
const dedicated = dedicatedRoutes();
const isDynamic = (part: string) => /^\[[^.].*\]$/.test(part);

function dedicatedFor(segments: string[]) {
  const matching = dedicated.filter(
    (route) =>
      route.path.length === segments.length &&
      route.path.every(
        (part, index) =>
          isDynamic(part) || (part === segments[index] && part !== PARAM),
      ),
  );
  // Next.js prefers a static segment over a dynamic one at the same place.
  return matching.sort(
    (a, b) => a.path.filter(isDynamic).length - b.path.filter(isDynamic).length,
  )[0];
}

test("the interface makes a known set of API calls", () => {
  assert.ok(
    calls.length >= 60,
    `only ${calls.length} API calls were found in the interface source`,
  );
  for (const call of calls)
    assert.ok(
      call.path.every((part) => part.length > 0),
      `${call.where}: /api/${call.path.join("/")} has an empty path segment`,
    );
});

type Resolution =
  | { kind: "dedicated"; route: (typeof dedicated)[number] }
  | { kind: "catch-all"; route: (typeof apiRoutes.routes)[number] | null };

function resolve(call: ClientCall): Resolution {
  const own = dedicatedFor(call.path);
  if (own) return { kind: "dedicated", route: own };
  const segments = call.path.map((part) =>
    part === PARAM ? "00000000-0000-4000-8000-000000000000" : part,
  );
  return {
    kind: "catch-all",
    route: apiRoutes.match(segments, call.method)?.route ?? null,
  };
}

test("every API call from the interface reaches a server route with that method", () => {
  const problems: string[] = [];
  for (const call of calls) {
    const shown = `${call.method} /api/${call.path.map((part) => (part === PARAM ? ":param" : part)).join("/")}`;
    const resolved = resolve(call);
    if (resolved.kind === "dedicated") {
      if (!resolved.route.methods.has(call.method))
        problems.push(
          `${call.where}: ${shown} is served by app/api/${resolved.route.path.join("/")}/route.ts, which has no ${call.method} handler`,
        );
    } else if (!resolved.route)
      problems.push(`${call.where}: ${shown} matches no server route`);
  }
  assert.deepEqual(problems, []);
});

test("every catch-all API route is called by the interface", () => {
  const called = new Set(
    calls.flatMap((call) => {
      const resolved = resolve(call);
      return resolved.kind === "catch-all" && resolved.route
        ? [resolved.route]
        : [];
    }),
  );
  const unused = apiRoutes.routes
    .filter((route) => !called.has(route))
    .map((route) => `${route.method} ${route.path}`);
  assert.deepEqual(
    unused,
    [],
    "Remove the unused route, or call it from features/shared/api.",
  );
});
