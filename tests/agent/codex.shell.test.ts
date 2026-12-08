/**
 * Codex の形の入力を変換スクリプト（.codex/hooks/claude-hooks.sh）に流し、Claude Code と同じフックが効くことを確かめる。
 */
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CHILD_TIMEOUT_MS, childEnv } from "../lib/child-env.ts";
import { hookOutput, ROOT } from "./helpers.ts";

describe("変換スクリプト（.codex/hooks/claude-hooks.sh）に Codex の形の入力を流す", () => {
  const run = (input: unknown) => {
    const r = spawnSync("bash", [join(ROOT, ".codex", "hooks", "claude-hooks.sh"), "PreToolUse"], {
      input: JSON.stringify({ hook_event_name: "PreToolUse", cwd: ROOT, ...(input as object) }),
      encoding: "utf8",
      cwd: ROOT,
      env: childEnv(),
      timeout: CHILD_TIMEOUT_MS,
    });
    expect(r.status).toBe(0);
    return r.stdout === "" ? undefined : hookOutput(r.stdout).hookSpecificOutput;
  };
  const patch = (file: string) => ({
    tool_name: "apply_patch",
    tool_input: { command: `*** Begin Patch\n*** Add File: ${file}\n+x\n*** End Patch\n` },
  });

  it.each(["issue", "pr"])("%s の最後のコメント削除だけを禁止する", (kind) => {
    const decision = (command: string) => run({ tool_name: "Bash", tool_input: { command } })?.permissionDecision;
    expect(decision(`gh ${kind} comment 1 --delete-last --yes`)).toBe("deny");
    expect(decision(`gh ${kind} comment 1 --body "使い方は --delete-last"`)).toBeUndefined();
    expect(decision(`gh ${kind} comment 1 --body '--delete-last'`)).toBeUndefined();
  });

  it("シェルのマージを止める", () => {
    expect(run({ tool_name: "Bash", tool_input: { command: "gh pr merge 1" } })?.permissionDecision).toBe("deny");
  });

  it("パッチで .env を書くのを止める", () => {
    expect(run(patch(".env"))?.permissionDecision).toBe("deny");
  });

  it("パッチで規約の paths に当たるファイルを書くと、規約を載せる", () => {
    expect(run(patch(".github/workflows/x.yml"))?.additionalContext).toContain(".claude/rules/workflows.md");
  });

  it("ふつうのコマンドには何も返さない", () => {
    expect(run({ tool_name: "Bash", tool_input: { command: "git status" }, session_id: "" })).toBeUndefined();
  });
});
