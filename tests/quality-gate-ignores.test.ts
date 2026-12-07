/**
 * 品質ゲートの道具（tsc・eslint・prettier・vitest）が、使い捨ての作業ディレクトリを揃って無視することを固定する。
 *
 * 真実源は `.gitignore` の「末尾 / 付き」のディレクトリ。そこに1行足したら全部の道具が無視すべき、という規約にして、
 * 書き漏らしをここで落とす。道具ごとに除外の持ち方が違う（tsc は exclude・eslint は globalIgnores・
 * prettier は .gitignore を既定で読む）ので、判定は設定の文字列ではなく道具自身の答えで行う。
 * 漏れると、手元の使い捨てのスクリプトや別の worktree の写しで、手元のゲートだけが落ちる。
 */
import { statSync } from "node:fs";
import { join } from "node:path";
import { ESLint } from "eslint";
import * as prettier from "prettier";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { readSource, REPO_ROOT, WORKTREES_DIR } from "./lib/sources.ts";
import { parseTsconfig, readTsconfigJson } from "./lib/ts-project.ts";
import vitestConfig from "../vitest.config.ts";

/**
 * 道具ごとに個別に扱うと確かめた生成物。ここへ入れたものはこのテストの対象にしない。
 * 「生成物だから」で足さない（どの道具も自力では無視しないものを入れると、そこで黙って漏れる）。
 */
const BUILD_OUTPUT_DIRS: Record<string, string> = {
  node_modules: "全部の道具が既定で無視する",
};

const gitignoreLines = () =>
  readSource(".gitignore")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#") && !line.startsWith("!") && !line.includes("*"));

const normalize = (line: string) => line.replace(/^\/+/, "").replace(/\/+$/, "");

const DIRS = [
  ...new Set(
    gitignoreLines()
      .filter((line) => line.endsWith("/"))
      .map(normalize)
      .filter((dir) => !(dir in BUILD_OUTPUT_DIRS)),
  ),
];

/** 使い捨てのスクリプトを置いた状況を模したパス（実在しなくてよい）。 */
const probe = (dir: string) => join(REPO_ROOT, dir, "scratch-probe.ts");

describe("品質ゲートの除外（使い捨ての作業ディレクトリ）", () => {
  it(".gitignore から対象を拾えている", () => {
    expect(DIRS).toContain("scratch");
    expect(DIRS).toContain("personal-memos");
    expect(DIRS).toContain(WORKTREES_DIR);
  });

  it("ディレクトリの指定に末尾 / が付いている（無いとこの検査から漏れる）", () => {
    const missing = gitignoreLines()
      .filter((line) => !line.endsWith("/") && !(normalize(line) in BUILD_OUTPUT_DIRS))
      .filter((line) => {
        try {
          return statSync(join(REPO_ROOT, normalize(line))).isDirectory();
        } catch {
          return false;
        }
      });
    expect(missing, ".gitignore でディレクトリを指すなら末尾に / を付ける").toEqual([]);
  });

  it.each(DIRS)("tsc が %s を型検査しない", (dir) => {
    const exclude = ((readTsconfigJson() as { exclude?: unknown }).exclude ?? []) as unknown[];
    const excluded = exclude.map((e) =>
      String(e)
        .replace(/^\.\//, "")
        .replace(/\/(\*\*\/\*|\*\*|\*)$/, "")
        .replace(/\/+$/, ""),
    );
    expect(
      excluded.some((e) => dir === e || dir.startsWith(`${e}/`)),
      `tsconfig.json の exclude に "${dir}"（かその親）が無い（tsc は .gitignore を読まない）`,
    ).toBe(true);
    const parsed = parseTsconfig();
    expect(parsed.errors.filter((e) => e.category === ts.DiagnosticCategory.Error)).toEqual([]);
    expect(parsed.fileNames.filter((f) => f.startsWith(join(REPO_ROOT, dir) + "/"))).toEqual([]);
  });

  it.each(DIRS)("eslint が %s を無視する", async (dir) => {
    const eslint = new ESLint({ cwd: REPO_ROOT });
    expect(
      await eslint.isPathIgnored(probe(dir)),
      `eslint.config.mjs の globalIgnores に "${dir}/**" が無い（eslint は .gitignore を読まない）`,
    ).toBe(true);
  });

  it.each(DIRS)("prettier が %s を無視する", async (dir) => {
    const info = await prettier.getFileInfo(probe(dir), {
      ignorePath: [join(REPO_ROOT, ".gitignore"), join(REPO_ROOT, ".prettierignore")],
    });
    expect(info.ignored, `prettier が "${dir}" を整形の対象にしている`).toBe(true);
  });

  it("vitest の全部の層が worktree の置き場のテストを拾わない", () => {
    const projects = (vitestConfig.test?.projects ?? []) as { test?: { name?: string; exclude?: string[] } }[];
    expect(projects).not.toEqual([]);
    for (const project of projects) {
      expect(
        (project.test?.exclude ?? []).map((e) => e.replace(/\/\*\*$/, "")),
        `vitest.config.ts の ${project.test?.name} の exclude に "${WORKTREES_DIR}" が無い（vitest の glob は . で始まるディレクトリにも入る）`,
      ).toContain(WORKTREES_DIR);
    }
  });
});
