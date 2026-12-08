/**
 * PreToolUse のフック（.claude/hooks/）が、止めるべきものを止め、止めてはいけないものを通すこと。
 * 判定は同じプロセスで checks を呼んで確かめる。入口（run.sh → pre-tool-use.ts）は hooks.shell.test.ts。
 */
import { mkdirSync, mkdtempSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { CHECKS } from "../../.claude/hooks/checks/index.ts";
import { commandsOf } from "../../.claude/hooks/lib/shell.ts";
import { ROOT, settings } from "./helpers.ts";

// 本体のクローン（.git がディレクトリ）と、その中の worktree（.git がファイル）を模した場所。
const BASE = realpathSync(mkdtempSync(join(tmpdir(), "sekigae-hooks-")));
const MAIN = join(BASE, "main");
const TREE = join(MAIN, ".claude", "worktrees", "1-x");
mkdirSync(join(MAIN, ".git"), { recursive: true });
mkdirSync(TREE, { recursive: true });
writeFileSync(join(TREE, ".git"), `gitdir: ${MAIN}/.git/worktrees/1-x\n`);
writeFileSync(join(MAIN, "README.md"), "");
afterAll(() => rmSync(BASE, { recursive: true, force: true }));

type Where = "main" | "tree";

interface Case {
  readonly tool?: string;
  readonly input: string | Record<string, unknown>;
  readonly where?: Where;
}

function denial({ tool = "Bash", input, where = "tree" }: Case): string | undefined {
  const toolInput = typeof input === "string" ? { command: input } : input;
  const cwd = where === "main" ? MAIN : TREE;
  const commands = tool === "Bash" ? commandsOf(String(toolInput["command"])) : undefined;
  if (tool === "Bash" && commands === undefined) return undefined;
  for (const check of CHECKS) {
    const reason = check({ tool, toolInput, cwd, commands });
    if (reason !== undefined) return reason;
  }
  return undefined;
}

const label = (c: Case) => `${c.tool ?? "Bash"}${c.where === "main" ? "（本体）" : ""}: ${JSON.stringify(c.input)}`;

const MUST_DENY: readonly Case[] = [
  { input: "gh issue comment 12 --delete-last" },
  { input: "gh -R o/r pr comment 12 --delete-last=true" },
  // マージと main への push
  { input: "gh pr merge 12 --squash" },
  { input: "gh api -X PUT repos/o/r/pulls/12/merge" },
  { input: "gh api graphql -f query='mutation { mergePullRequest(input: {}) { clientMutationId } }'" },
  { input: "gh api -X POST repos/o/r/merges -f base=main -f head=x" },
  { input: "gh api graphql -f query='mutation { enqueuePullRequest(input: {}) { clientMutationId } }'" },
  { input: "gh pr merge 12 --auto --squash" },
  { input: "pnpm gate && gh pr merge 12" },
  { input: "echo $(gh pr merge 12)" },
  { input: "bash -c 'gh pr merge 12'" },
  { input: "sudo gh pr merge 12" },
  { input: "env GH_TOKEN=x gh pr merge 12" },
  { input: "bash <<'EOF'\ngh pr merge 12\nEOF" },
  { input: "eval 'gh pr merge 12'" },
  { input: "git push origin main" },
  { input: "git push origin HEAD:main" },
  { input: "git push -f origin +HEAD:refs/heads/main" },
  // 秘密のファイル
  { input: "cat .env" },
  { input: "grep KEY .env.local" },
  { input: "X=$(cat .env.local)" },
  { input: "echo x > .env" },
  { input: "node --env-file=.env app.js" },
  { input: "git diff .env.production" },
  { tool: "Read", input: { file_path: `${TREE}/.env` } },
  { tool: "Edit", input: { file_path: ".env" } },
  { tool: "Write", input: { file_path: ".env.local" } },
  { tool: "Grep", input: { pattern: "KEY", path: ".env" } },
  { tool: "Glob", input: { pattern: "**/.env*" } },
  // 全 worktree で共有しているもの
  { input: "git stash" },
  { input: "git stash pop" },
  { input: "git stash push -m x" },
  { input: "git config user.name x" },
  { input: "git config --global core.editor vim" },
  { input: "git config --unset core.hooksPath" },
  { input: "git switch -c feat/1-x", where: "main" },
  { input: "git checkout -b feat/1-x", where: "main" },
  { input: "git switch feat/1-x", where: "main" },
  { input: `git -C ${MAIN} switch feat/1-x` },
  { input: `cd ${MAIN} && git switch feat/1-x` },
  // 名前一致の pkill / killall
  { input: "pkill -f vite" },
  { input: "killall node" },
  { input: "pkill -f wrangler" },
  { input: `pkill -f ${TREE}/node_modules/.bin/vite`, where: "main" },
  { input: `pkill -f ${TREE}/claude` },
];

const MUST_ALLOW: readonly Case[] = [
  { input: 'gh pr comment 1 --body "gh issue comment 1 --delete-last"' },
  { input: "gh pr comment 1 --delete-last=false" },
  // 引用符の中・ヒアドキュメントの本文・検索語にだけ出るもの
  { input: 'gh pr create --title "x" --body "a; gh pr merge 1"' },
  { input: 'git commit -m "gh pr merge を止める"' },
  { input: 'grep -rn "gh pr merge" .claude' },
  { input: "cat <<'EOF' > scratch/body.md\ngh pr merge 1\ngit stash\nEOF" },
  { input: 'gh pr create --body "Read(.env) を塞ぐ"' },
  { input: 'grep -n "pkill" docs/agents.md' },
  // ふつうの git
  { input: "git merge origin/main" },
  { input: "git push -u origin HEAD" },
  { input: "git push origin feat/5-x" },
  { input: "git status" },
  { input: "git check-ignore .env" },
  { input: "git add .gitignore" },
  { input: "git stash list" },
  { input: "git stash show -p stash@{0}" },
  { input: "git config --get user.name" },
  { input: "git config --list" },
  { input: "git -c core.quotepath=false status" },
  { input: "git switch feat/1-x" },
  { input: "git switch -c feat/2-y" },
  { input: "git switch main", where: "main" },
  { input: "git checkout -- README.md", where: "main" },
  { input: "git checkout README.md", where: "main" },
  { input: "git pull", where: "main" },
  // 雛形と、有無を見るだけのもの
  { input: "cat .env.example" },
  { input: "ls -la .env" },
  { input: "test -f .env" },
  { tool: "Read", input: { file_path: `${TREE}/.env.example` } },
  { tool: "Grep", input: { pattern: ".env", path: "src" } },
  { tool: "Write", input: { file_path: `${TREE}/web/src/main.ts` } },
  // 自分の worktree に絞った pkill
  { input: `pkill -f ${TREE}/node_modules/.bin/vite` },
  // 解析できない入力は素通り
  { input: 'echo "unterminated' },
];

describe("止めるもの（MUST_DENY）", () => {
  it.each(MUST_DENY.map((c) => [label(c), c] as const))("%s", (_, c) => {
    expect(denial(c)).toBeTypeOf("string");
  });
});

describe("通すもの（MUST_ALLOW）", () => {
  it.each(MUST_ALLOW.map((c) => [label(c), c] as const))("%s", (_, c) => {
    expect(denial(c)).toBeUndefined();
  });
});

describe("settings.json への登録", () => {
  const entries = settings().hooks["PreToolUse"] ?? [];

  it("PreToolUse で run.sh 経由の pre-tool-use.ts を呼ぶ", () => {
    const entry = entries.find((e) =>
      e.hooks.some((h) => h.command.includes("run.sh") && h.command.includes("pre-tool-use.ts")),
    );
    expect(entry).toBeDefined();
    for (const tool of ["Bash", "Read", "Edit", "Write", "Grep", "Glob"]) {
      expect(new RegExp(`^(${entry?.matcher})$`).test(tool), tool).toBe(true);
    }
  });

  it("WorktreeCreate / WorktreeRemove で worktree のスクリプトを呼ぶ（入口を1本にする）", () => {
    const all = settings().hooks;
    expect(all["WorktreeCreate"]?.[0]?.hooks[0]?.command).toContain("scripts/worktree/create.sh");
    expect(all["WorktreeRemove"]?.[0]?.hooks[0]?.command).toContain("scripts/worktree/remove.sh");
    // allow に入れても効かない。作り方は WorktreeCreate が決める。
    expect(settings().permissions.allow).not.toContain("EnterWorktree");
  });

  it("run.sh に実行権限がある", () => {
    expect(statSync(join(ROOT, ".claude", "hooks", "run.sh")).mode & 0o111).not.toBe(0);
  });
});
