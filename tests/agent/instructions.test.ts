/**
 * 指示の置き場（CLAUDE.md・.claude/rules・skills・docs）の形と、互いの参照が切れていないこと。
 */
import { existsSync } from "node:fs";
import { join, matchesGlob } from "node:path";
import { describe, expect, it } from "vitest";
import { parseRule } from "../../.claude/hooks/lib/rules.ts";
import { sourceFiles, trackedTextFiles } from "../lib/sources.ts";
import { frontmatter, read, ROOT, ruleFiles, skillNames } from "./helpers.ts";

const skills = skillNames();
const rules = ruleFiles();
const claudeMd = read("CLAUDE.md");

describe("skill の形", () => {
  it.each(skills)("%s", (name) => {
    const { fields, body } = frontmatter(read(`.claude/skills/${name}/SKILL.md`));
    expect(fields["name"]).toBe(name);
    expect(fields["description"]?.length ?? 0).toBeGreaterThan(0);
    // 人は slash command を打たない運用。止める場所は本文とフックで決める。
    expect(fields["disable-model-invocation"]).toBeUndefined();
    expect(body).toContain("決定はこの台本が持たない");
  });

  it("本文や CLAUDE.md が名前を出す skill は、すべて在る", () => {
    const texts = [claudeMd, ...skills.map((s) => read(`.claude/skills/${s}/SKILL.md`))];
    const named = new Set(texts.flatMap((t) => [...t.matchAll(/skill `([\w-]+)`/g)].map((m) => m[1])));
    for (const name of named) expect(skills, `skill \`${name}\``).toContain(name);
  });
});

describe("規約（.claude/rules）", () => {
  const files = trackedTextFiles().map((f) => f.rel);

  it.each(rules)("%s の paths: は、在るファイルに当たる", (f) => {
    const rule = parseRule(f.replace(/\.md$/, ""), read(`.claude/rules/${f}`));
    expect(rule.paths.length).toBeGreaterThan(0);
    for (const glob of rule.paths) {
      expect(
        files.some((p) => matchesGlob(p, glob)),
        `${glob} に当たるファイルが無い`,
      ).toBe(true);
    }
  });

  it.each(rules)("%s は CLAUDE.md の「触る場所で出し分けている規約」に名前がある", (f) => {
    const section = claudeMd.split("## 触る場所で出し分けている規約")[1]?.split("\n## ")[0] ?? "";
    expect(section).toContain(`\`${f.replace(/\.md$/, "")}\``);
  });
});

describe("docs", () => {
  it("docs/*.md は、すべて docs/README.md の索引にある", () => {
    const index = read("docs/README.md");
    for (const f of sourceFiles({ roots: ["docs"], ext: "md" })
      .map((p) => p.replace(/^docs\//, ""))
      .filter((f) => f !== "README.md")) {
      expect(index, f).toContain(`(${f})`);
    }
  });

  it("CLAUDE.md と skill が指すファイルは在る", () => {
    const texts = [claudeMd, ...skills.map((s) => read(`.claude/skills/${s}/SKILL.md`))];
    const paths = texts.flatMap((t) =>
      [...t.matchAll(/`((?:docs|scripts|\.claude|\.codex|\.github|tests)\/[\w./-]+)`/g)].map((m) => m[1] ?? ""),
    );
    // `.claude/worktrees/` は作業のたびに作る置き場（gitignore 済み）。
    for (const p of paths.filter((p) => !p.startsWith(".claude/worktrees"))) {
      expect(existsSync(join(ROOT, p.replace(/\/$/, ""))), p).toBe(true);
    }
  });
});
