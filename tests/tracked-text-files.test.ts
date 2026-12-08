import { execFileSync } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempDisposableSync,
  renameSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { CHILD_TIMEOUT_MS, childEnv } from "./lib/child-env.ts";
import { trackedTextFiles } from "./lib/sources.ts";

function git(cwd: string, ...args: string[]) {
  execFileSync("git", args, { cwd, env: childEnv(), timeout: CHILD_TIMEOUT_MS });
}

it("ファイルの本文とリンクの文字列を読み、削除したファイルは除く", () => {
  using temp = mkdtempDisposableSync(join(tmpdir(), "tracked-text-"));
  const root = join(temp.path, "repo");
  mkdirSync(root);
  git(root, "init", "--quiet");
  writeFileSync(join(root, "file"), "本文");
  writeFileSync(join(root, "binary"), "a\0b");
  writeFileSync(join(root, "deleted"), "");
  mkdirSync(join(root, "dir"));
  writeFileSync(join(root, "dir", "child"), "移動前");
  git(root, "add", ".");
  unlinkSync(join(root, "deleted"));
  renameSync(join(root, "dir"), join(temp.path, "moved"));
  symlinkSync("../moved", join(root, "dir"));
  symlinkSync("file", join(root, "link"));
  symlinkSync("missing", join(root, "dangling"));
  const found = new Map(trackedTextFiles({ root }).map(({ rel, text }) => [rel, text]));
  expect([...found.keys()].sort()).toEqual(["dangling", "dir", "file", "link"]);
  expect(found.get("file")).toBe("本文");
  expect(found.get("link")).toBe("file");
  expect(found.get("dangling")).toBe("missing");
  expect(found.get("dir")).toBe("../moved");
});

it.skipIf(process.getuid?.() === 0)("読めないファイルがあると相対パスと原因を報告する", () => {
  using temp = mkdtempDisposableSync(join(tmpdir(), "tracked-text-"));
  git(temp.path, "init", "--quiet");
  const file = join(temp.path, "unreadable");
  writeFileSync(file, "本文");
  chmodSync(file, 0);
  try {
    expect(() => trackedTextFiles({ root: temp.path })).toThrow(/unreadable.*EACCES/);
  } finally {
    chmodSync(file, 0o600);
  }
});
