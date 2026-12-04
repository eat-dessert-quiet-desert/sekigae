/**
 * ソースに生の制御文字を入れない。NUL がファイルの先頭近くにあると grep / ripgrep がバイナリと見なして
 * 中身を出さず、そのファイルがコード検索から丸ごと消える。書きたいならエスケープ（`\0`）で書く。
 */
import { describe, expect, it } from "vitest";
import { lineOf, sourceTexts } from "./lib/sources.ts";

/** 許すのは改行・復帰・タブだけ。この正規表現自体もエスケープで書く。 */
// eslint-disable-next-line no-control-regex -- 制御文字を見つけるための正規表現なので、制御文字を範囲に書く
const RAW_CONTROL_CHAR = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/;

const SOURCES = sourceTexts({ roots: ["web/src", "scripts", "tests", ".claude/hooks"], includeTests: true });

describe("ソースに生の制御文字を入れない", () => {
  it("走査が空振りしていない", () => {
    expect(SOURCES.length).toBeGreaterThan(20);
    expect(RAW_CONTROL_CHAR.test("a\u0000b")).toBe(true);
    expect(RAW_CONTROL_CHAR.test("a\tb\r\n")).toBe(false);
  });

  it("NUL などを生のバイトで書いていない", () => {
    const offenders = SOURCES.filter(({ text }) => RAW_CONTROL_CHAR.test(text)).map(({ rel, text }) => {
      const index = text.search(RAW_CONTROL_CHAR);
      return `${rel}:${lineOf(text, index)}（U+${text.charCodeAt(index).toString(16).padStart(4, "0").toUpperCase()}）`;
    });
    expect(offenders, "生の制御文字が入っている。エスケープ（NUL なら \\0）で書く").toEqual([]);
  });
});
