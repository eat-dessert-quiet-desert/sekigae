/**
 * 手元のマシンの絶対パス（ユーザー名の入ったホームディレクトリ）をコミットしない。
 *
 * 書いた本人の PC でしか意味を持たず、public なリポジトリではユーザー名まで出る。
 * リポジトリの中は頂点からの相対パス、ホームの下は `~/…` で書く。手元の置き場そのものはエージェントのメモリへ。
 * ユーザー名の位置を `...` にした説明文（`/Users/...`）は許す。
 */
import { describe, expect, it } from "vitest";
import { lineOf, trackedTextFiles } from "./lib/sources.ts";

const LOCAL_ABS_PATH = /(?<![\w./~-])\/(?:Users|home)\/[A-Za-z0-9_-][A-Za-z0-9._-]*|(?<!\w)[A-Za-z]:\\Users\\/;

/** 見本を持つこのテスト自身だけを外す。ほかを足さない。 */
const SELF = "tests/no-local-absolute-paths.test.ts";

export function localPathOffenders(files: readonly { rel: string; text: string }[]): string[] {
  return files.flatMap(({ rel, text }) => {
    const found = LOCAL_ABS_PATH.exec(text);
    return found ? [`${rel}:${lineOf(text, found.index)}（${found[0]}）`] : [];
  });
}

describe("手元の絶対パスをコミットしない", () => {
  const files = trackedTextFiles({ exclude: [SELF] });

  it("走査が空振りしていない", () => {
    expect(files.length).toBeGreaterThan(50);
    expect(localPathOffenders([{ rel: "a.md", text: "x\n/Users/someone/dev/app" }])).toEqual([
      "a.md:2（/Users/someone）",
    ]);
    expect(LOCAL_ABS_PATH.test("/home/someone/work")).toBe(true);
    expect(LOCAL_ABS_PATH.test("C:\\Users\\someone")).toBe(true);
    // 許すもの: 語中のパス・説明文・ホーム相対。
    expect(LOCAL_ABS_PATH.test("Admin/Users/Edit")).toBe(false);
    expect(LOCAL_ABS_PATH.test("`/Users/...` のように書かない")).toBe(false);
    expect(LOCAL_ABS_PATH.test("~/dev/app")).toBe(false);
  });

  it("コード・コメント・ドキュメントに手元の絶対パスが無い", () => {
    expect(
      localPathOffenders(files),
      "手元の絶対パスが入っている。リポジトリの中は頂点からの相対パス、ホームの下は `~/…` で書く",
    ).toEqual([]);
  });
});
