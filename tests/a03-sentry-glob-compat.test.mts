import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";

const projectRoot = process.cwd();
const sentryRequire = createRequire(path.join(projectRoot, "node_modules/@sentry/bundler-plugins/package.json"));
const { globFiles } = sentryRequire("@sentry/bundler-plugins/core") as {
  globFiles(patterns: string | string[], options?: { root?: string; ignore?: string | string[] }): Promise<string[]>;
};

function fixture() {
  const parent = path.join(projectRoot, "build/a03-sentry-glob-validation");
  mkdirSync(parent, { recursive: true });
  const root = mkdtempSync(path.join(parent, "glob-"));
  for (const [file, contents] of [
    ["static/app.js", "app"],
    ["static/app.js.map", "map"],
    ["static/ignored/chunk.js", "ignored"],
    ["static/ignored/chunk.js.map", "ignored-map"],
    ["static/assets/chunk.mjs", "module"],
    ["delete/old.js.map", "old-map"],
    ["delete/keep.txt", "keep"],
  ]) {
    const target = path.join(root, file);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, contents);
  }
  return { root, dispose: () => rmSync(root, { recursive: true, force: true }) };
}

test("Sentry source-map glob includes matching artifacts and honors ignore", async (t) => {
  const value = fixture();
  t.after(value.dispose);
  const found = await globFiles([
    path.join(value.root, "static/**/*.js"),
    path.join(value.root, "static/**/*.js.map"),
    path.join(value.root, "static/**/*.mjs"),
  ], {
    ignore: [path.join(value.root, "static/ignored/**")],
  });
  assert.deepEqual(found.map((file) => path.relative(value.root, file).split(path.sep).join("/")).sort(), [
    "static/app.js",
    "static/app.js.map",
    "static/assets/chunk.mjs",
  ]);
});

test("Sentry Rollup root globs discover JavaScript and map files beneath outputDir", async (t) => {
  const value = fixture();
  t.after(value.dispose);
  const found = await globFiles(["/**/*.js", "/**/*.js.map"], { root: path.join(value.root, "static") });
  assert.deepEqual(found.map((file) => path.relative(value.root, file).split(path.sep).join("/")).sort(), [
    "static/app.js",
    "static/app.js.map",
    "static/ignored/chunk.js",
    "static/ignored/chunk.js.map",
  ]);
});

test("Sentry cleanup globs find only artifacts selected for deletion", async (t) => {
  const value = fixture();
  t.after(value.dispose);
  const found = await globFiles(path.join(value.root, "delete", "**", "*.js.map"));
  assert.deepEqual(found, [path.join(value.root, "delete/old.js.map")]);
});
