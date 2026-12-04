/**
 * 残課題の印（TODO: など）をコードやドキュメントに残さない。残課題は GitHub の issue にする（CLAUDE.md「進め方」）。
 */
import { describe, expect, it } from "vitest";
import { lineOf, trackedTextFiles } from "./lib/sources.ts";

const LEFTOVER = /\b(TODO|FIXME|XXX)\s*[:(]/;

/** 見本を持つこのテスト自身だけを外す。 */
const SELF = "tests/leftover-markers.test.ts";

export function leftoverOffenders(files: readonly { rel: string; text: string }[]): string[] {
  return files.flatMap(({ rel, text }) => {
    const found = LEFTOVER.exec(text);
    return found ? [`${rel}:${lineOf(text, found.index)}（${found[1]}）`] : [];
  });
}

describe("残課題の印を残さない", () => {
  const files = trackedTextFiles({ exclude: [SELF] });

  it("走査が空振りしていない", () => {
    expect(files.length).toBeGreaterThan(50);
    expect(leftoverOffenders([{ rel: "a.ts", text: "// TODO: 直す" }])).toEqual(["a.ts:1（TODO）"]);
    expect(leftoverOffenders([{ rel: "a.md", text: "TODO・残課題は issue にする" }])).toEqual([]);
  });

  it("コード・ドキュメントに残課題の印が無い", () => {
    expect(leftoverOffenders(files), "残課題はコードやドキュメントに書かず、GitHub の issue にする").toEqual([]);
  });
});
