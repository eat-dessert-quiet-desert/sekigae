/**
 * 手元のマシンの場所（ユーザー名の入った絶対パスと、ホームの下のフォルダ構成）をコミットしない。
 *
 * どちらも書いた本人の PC でしか意味を持たず、public なリポジトリではユーザー名や手元のフォルダの並べ方まで出る。
 * リポジトリの中は頂点からの相対パスで書く。ホームの下は、道具の標準の置き場（`~/.claude`・`~/.cargo`・`~/Library` など）
 * だけを書き、手元のフォルダ構成（`~/<フォルダ>/…`）は書かない。手元の置き場そのものはエージェントのメモリへ。
 * ユーザー名の位置を `...` にした説明文（`/Users/...`）と、省略の `~/…` は許す。
 */
import { describe, expect, it } from "vitest";
import { lineOf, trackedTextFiles } from "./lib/sources.ts";

const PATTERNS: readonly { name: string; re: RegExp }[] = [
  {
    name: "ユーザー名の入った絶対パス",
    re: /(?<![\w./~-])\/(?:Users|home)\/[A-Za-z0-9_-][A-Za-z0-9._-]*|(?<!\w)[A-Za-z]:\\Users\\/,
  },
  {
    // ドットで始まる置き場（道具の標準）・`~/Library`（OS の標準）・省略の `~/…` は通す。
    name: "ホームの下のフォルダ構成",
    re: /(?:(?<![\w./~-])~|\$\{?HOME\}?)\/(?!Library\b)[A-Za-z0-9][\w.-]*/,
  },
];

/** 見本を持つこのテスト自身だけを外す。ほかを足さない。 */
const SELF = "tests/no-local-absolute-paths.test.ts";

export function localPathOffenders(files: readonly { rel: string; text: string }[]): string[] {
  return files.flatMap(({ rel, text }) =>
    PATTERNS.flatMap(({ name, re }) => {
      const found = re.exec(text);
      return found ? [`${rel}:${lineOf(text, found.index)}（${name}: ${found[0]}）`] : [];
    }),
  );
}

const one = (text: string) => localPathOffenders([{ rel: "x", text }]);

describe("手元のマシンの場所をコミットしない", () => {
  const files = trackedTextFiles({ exclude: [SELF] });

  it("走査が空振りしていない", () => {
    expect(files.length).toBeGreaterThan(50);
    expect(localPathOffenders([{ rel: "a.md", text: "x\n/Users/someone/dev/app" }])).toEqual([
      "a.md:2（ユーザー名の入った絶対パス: /Users/someone）",
    ]);
    expect(one("~/projects/app を開く")).toEqual(["x:1（ホームの下のフォルダ構成: ~/projects）"]);
    for (const sample of [
      "/home/someone/work",
      "C:\\Users\\someone",
      "~/dev/app",
      "cd ~/src",
      "`~/work/app`",
      "$HOME/projects/app",
      "${HOME}/projects/app",
    ]) {
      expect(one(sample), sample).toHaveLength(1);
    }
    // 許すもの: 語中のパス・説明文・道具と OS の標準の置き場・省略。
    for (const allowed of [
      "Admin/Users/Edit",
      "`/Users/...` のように書かない",
      "~/.claude/CLAUDE.md",
      "~/.cargo/bin",
      "$HOME/.config/app",
      "~/Library/Caches",
      "ホームの下は `~/…` と省略する",
      "~/<フォルダ>/… の形",
      "https://example.com/~/app",
    ]) {
      expect(one(allowed), allowed).toEqual([]);
    }
  });

  it("コード・コメント・ドキュメントに手元のマシンの場所が無い", () => {
    expect(
      localPathOffenders(files),
      "手元のマシンの場所が入っている。リポジトリの中は頂点からの相対パスで書く。ホームの下は道具の標準の置き場（`~/.claude` など）だけ書き、手元のフォルダ構成は書かない（docs/public-repo.md）",
    ).toEqual([]);
  });
});
