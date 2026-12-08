/**
 * Codex に、Claude Code と同じ指示・skill・権限・フックが効いていること（docs/agents.md「Codex への渡し方」）。
 */
import { lstatSync, readlinkSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { read, ROOT, settings } from "./helpers.ts";

const permissions = settings().permissions;

/** 途中に `*` が入り、Codex の前方一致の規則で書けないもの。フックか、人の判断に任せる。 */
const NOT_MIRRORED: Record<string, string> = {
  "Bash(gh api repos/:owner/:repo/pulls/*/merge *)": "フック（checks/merge.ts）が止める",
  "Bash(gh issue comment * --delete-last*)":
    "両クライアントのフックで判定する（codex.shell.test.ts・hooks.shell.test.ts）",
  "Bash(gh pr comment * --delete-last*)":
    "両クライアントのフックで判定する（codex.shell.test.ts・hooks.shell.test.ts）",
};

interface CodexRule {
  readonly pattern: string[];
  readonly decision: string;
}

const codexRules: CodexRule[] = [
  ...read(".codex/rules/claude-permissions.rules").matchAll(/prefix_rule\(pattern = \[([^\]]*)\], decision = "(\w+)"/g),
].map((m) => ({ pattern: [...(m[1] ?? "").matchAll(/"([^"]*)"/g)].map((w) => w[1] ?? ""), decision: m[2] ?? "" }));

const mirrored = (["deny", "ask"] as const).flatMap((kind) =>
  permissions[kind]
    .filter((r) => r.startsWith("Bash(") && !(r in NOT_MIRRORED))
    .map((rule) => ({
      rule,
      kind,
      words: rule
        .replace(/^Bash\(/, "")
        .replace(/ \*\)$/, "")
        .split(" "),
    })),
);

describe("settings.json の Bash の deny / ask と .codex/rules の突き合わせ", () => {
  it.each(mirrored.map((m) => [m.rule, m] as const))("%s が写してある", (_, m) => {
    const decision = m.kind === "deny" ? "forbidden" : "prompt";
    expect(codexRules).toContainEqual({ pattern: m.words, decision });
  });

  it("写していないものは、途中に * が入るものだけ", () => {
    for (const rule of Object.keys(NOT_MIRRORED)) {
      expect([...permissions.deny, ...permissions.ask]).toContain(rule);
      expect(rule.replace(/ \*\)$/, ")").replace(/\*\)$/, ")")).toContain("*");
    }
  });

  it("Codex の規則は、すべて settings.json に元がある", () => {
    for (const r of codexRules) {
      expect(
        mirrored.map((m) => m.words.join(" ")),
        r.pattern.join(" "),
      ).toContain(r.pattern.join(" "));
    }
  });
});

describe("リンクと hooks.json", () => {
  it.each([
    ["AGENTS.md", "CLAUDE.md"],
    [".agents/skills", "../.claude/skills"],
  ])("%s → %s", (link, target) => {
    expect(lstatSync(join(ROOT, link)).isSymbolicLink()).toBe(true);
    expect(readlinkSync(join(ROOT, link))).toBe(target);
  });

  it("hooks.json は、各イベントで変換スクリプトを呼ぶだけ", () => {
    const hooks = (
      JSON.parse(read(".codex/hooks.json")) as { hooks: Record<string, { hooks: { command: string }[] }[]> }
    ).hooks;
    expect(Object.keys(hooks).sort()).toEqual(["PostToolUse", "PreToolUse", "Stop"]);
    for (const [event, entries] of Object.entries(hooks)) {
      for (const e of entries) for (const h of e.hooks) expect(h.command).toContain(`claude-hooks.sh" ${event}`);
    }
  });
});
