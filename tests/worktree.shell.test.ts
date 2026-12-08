/**
 * タスクごとの git worktree の作る・消す仕掛け（scripts/worktree/・scripts/dev-stop.sh・.husky/post-merge）を固定する。
 *
 * **このリポジトリ自身には当てない。** 毎回、一時ディレクトリに git リポジトリと worktree を作り、cwd をそこに固定する
 * （判定を間違えたスクリプトが、テストを走らせている worktree を消すのを防ぐ）。
 * GitHub には繋がない。gh は PR の一覧を返すだけの偽物にする。
 */
import { type ChildProcess, execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { childEnv } from "./lib/child-env.ts";
import { REPO_ROOT } from "./lib/sources.ts";

const LIB = join(REPO_ROOT, "scripts/worktree/lib.sh");
const REMOVE = join(REPO_ROOT, "scripts/worktree/remove.sh");
const PRUNE = join(REPO_ROOT, "scripts/worktree/prune.sh");
const DEV_STOP = join(REPO_ROOT, "scripts/dev-stop.sh");
const POST_MERGE = join(REPO_ROOT, ".husky/post-merge");
/** スクリプトは中で lsof（全プロセスの走査）と sleep を使うので、ほかのテストより長く待つ。 */
const SCRIPT_TIMEOUT = 20_000;
const TEST_TIMEOUT = 30_000;

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-C", cwd, ...args], {
    env: childEnv(),
    encoding: "utf8",
    timeout: SCRIPT_TIMEOUT,
  }).trim();
}

function lib(fn: string, ...args: string[]): string {
  return execFileSync("bash", ["-c", `. "$0"; ${fn} "$@"`, LIB, ...args], {
    env: childEnv(),
    encoding: "utf8",
    timeout: SCRIPT_TIMEOUT,
  }).trim();
}

function inDir(cwd: string, cmd: string, args: string[], extra: Record<string, string> = {}) {
  const r = spawnSync(cmd, args, { cwd, env: childEnv(extra), encoding: "utf8", timeout: SCRIPT_TIMEOUT });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

/** 本体と、追加の worktree（feat/1-trial）を1つ作る。 */
function repoWithWorktree(name = "1-trial", branch = "feat/1-trial") {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "sekigae-wt-")));
  const main = join(base, "app");
  execFileSync("git", ["init", "-q", "-b", "main", main], { env: childEnv(), timeout: SCRIPT_TIMEOUT });
  writeFileSync(join(main, "README.md"), "x\n");
  writeFileSync(join(main, ".gitignore"), readFileSync(join(REPO_ROOT, ".gitignore")));
  mkdirSync(join(main, "personal-memos"));
  writeFileSync(join(main, "personal-memos/.gitkeep"), "");
  git(main, "add", "-f", "personal-memos/.gitkeep");
  git(main, "add", ".");
  git(main, "-c", "user.name=t", "-c", "user.email=t@localhost", "commit", "-q", "-m", "init");
  const wt = addWorktree(main, name, branch);
  return { main, wt };
}

function addWorktree(main: string, name: string, branch: string): string {
  const wt = join(main, ".claude", "worktrees", name);
  git(main, "worktree", "add", "-q", "-b", branch, wt);
  return wt;
}

describe("名前から決まるもの（lib.sh）", () => {
  it("名前の形からブランチの種類・番号・ディレクトリ名を決める", () => {
    expect(lib("wt_parse_name", "12-some-task")).toBe("feat|12|some-task|12-some-task");
    expect(lib("wt_parse_name", "fix-12-bug")).toBe("fix|12|bug|12-bug");
    expect(lib("wt_parse_name", "chore/3-ci")).toBe("chore|3|ci|3-ci");
    expect(lib("wt_parse_name", "docs-4-Read-Me")).toBe("docs|4|read-me|4-read-me");
    expect(lib("wt_parse_name", "12")).toBe("feat|12||12");
    expect(lib("wt_parse_name", "agent-a1b2")).toBe("wt|||agent-a1b2");
    expect(lib("wt_parse_name", "test-runner")).toBe("wt|||test-runner");
  });

  it("呼び出し側の IFS が `|` でも、種類付きの名前を分けられる（create.sh の読み方）", () => {
    const read = (name: string) =>
      execFileSync(
        "bash",
        [
          "-c",
          `. "$0"; IFS='|' read -r kind number slug dir <<<"$(wt_parse_name "$1")"; echo "$kind/$number-$slug $dir"`,
          LIB,
          name,
        ],
        { env: childEnv(), encoding: "utf8", timeout: SCRIPT_TIMEOUT },
      ).trim();
    expect(read("chore-6-bump-rust")).toBe("chore/6-bump-rust 6-bump-rust");
    expect(read("fix/7-wt-kind-name")).toBe("fix/7-wt-kind-name 7-wt-kind-name");
  });

  it("create.sh は名前を分けてから読む（IFS をコマンド置換に効かせない）", () => {
    const text = readFileSync(join(REPO_ROOT, "scripts/worktree/create.sh"), "utf8");
    expect(text).not.toMatch(/^[^#\n]*IFS=[^\n]*<<<\s*"\$\(/m);
  });

  it(
    "置き場は worktree の中から呼んでも本体基準で、探すのは登録から",
    () => {
      const { main, wt } = repoWithWorktree();
      expect(lib("wt_home", wt)).toBe(join(main, ".claude", "worktrees"));
      expect(lib("wt_find", "1-trial", main)).toBe(wt);
      expect(lib("wt_find", "9-absent", main)).toBe("");
    },
    TEST_TIMEOUT,
  );

  it(
    "wt_owns は、本体から見たときだけ置き場の中を他人として除く",
    () => {
      const { main, wt } = repoWithWorktree();
      const owns = (root: string, cwd: string) =>
        spawnSync("bash", ["-c", `. "$0"; wt_owns "$1" "$2"`, LIB, root, cwd], {
          env: childEnv(),
          timeout: SCRIPT_TIMEOUT,
        }).status;
      expect(owns(main, join(main, "web"))).toBe(0);
      expect(owns(main, join(wt, "web"))).toBe(1);
      expect(owns(wt, join(wt, "web"))).toBe(0);
      expect(owns(wt, main)).toBe(1);
    },
    TEST_TIMEOUT,
  );
});

describe("片づけ（remove.sh）", () => {
  const rm = (cwd: string, target: string) => inDir(cwd, "bash", [REMOVE, target]);

  it(
    "本体のクローンと、登録されていないパスは片づけない",
    () => {
      const { main } = repoWithWorktree();
      expect(rm(main, main).status).not.toBe(0);
      expect(existsSync(main)).toBe(true);
      const stray = join(main, ".claude", "worktrees", "9-stray");
      mkdirSync(stray, { recursive: true });
      expect(rm(main, stray).status).not.toBe(0);
      expect(existsSync(stray)).toBe(true);
    },
    TEST_TIMEOUT,
  );

  it(
    "中でまだプロセスが動いていれば消さず、PID を出す",
    async () => {
      const { main, wt } = repoWithWorktree();
      const child = spawn("sleep", ["30"], { cwd: wt, stdio: "ignore", env: childEnv() });
      try {
        await new Promise((r) => child.once("spawn", r));
        const r = rm(main, wt);
        expect(r.status).not.toBe(0);
        expect(r.stderr).toContain("プロセスが動いている");
        expect(r.stderr).toContain(String(child.pid));
        expect(existsSync(wt)).toBe(true);
      } finally {
        child.kill();
      }
    },
    TEST_TIMEOUT,
  );

  it(
    "worktree の中から流すと、消さずに本体へ移るよう案内する",
    () => {
      const { wt } = repoWithWorktree();
      const sub = join(wt, "sub");
      mkdirSync(sub);
      for (const cwd of [wt, sub]) {
        const r = rm(cwd, "1-trial");
        expect(r.status).not.toBe(0);
        expect(r.stderr).toContain("本体のクローン");
        expect(existsSync(wt)).toBe(true);
      }
    },
    TEST_TIMEOUT,
  );

  it(
    "フック（stdin の JSON）として中から呼ばれたときは、本体へ移ってから消す",
    () => {
      const { wt } = repoWithWorktree();
      const r = spawnSync("bash", [REMOVE], {
        cwd: wt,
        env: childEnv(),
        encoding: "utf8",
        timeout: SCRIPT_TIMEOUT,
        input: JSON.stringify({ worktree_path: wt }),
      });
      expect(r.stderr).not.toContain("プロセスが動いている");
      expect(existsSync(wt)).toBe(false);
    },
    TEST_TIMEOUT,
  );

  it(
    "誰も使っていない worktree は消し、ブランチは残す",
    () => {
      const { main, wt } = repoWithWorktree();
      rm(main, wt);
      expect(existsSync(wt)).toBe(false);
      expect(git(main, "branch", "--list", "feat/1-trial")).toContain("feat/1-trial");
    },
    TEST_TIMEOUT,
  );

  it(
    "名前で渡しても、登録から探して消す",
    () => {
      const { main, wt } = repoWithWorktree();
      rm(main, "1-trial");
      expect(existsSync(wt)).toBe(false);
    },
    TEST_TIMEOUT,
  );

  it("--force を付けない", () => {
    expect(readFileSync(REMOVE, "utf8")).not.toMatch(/^[^#\n]*worktree remove[^\n]*--force/m);
  });
});

describe("dev サーバーの停止（dev-stop.sh）", () => {
  /** cwd を dir にして、listen し続ける node を起こす。script はその中に置く（コマンドの形で dev サーバーかが決まる）。 */
  async function listener(dir: string, script: string): Promise<ChildProcess> {
    const file = join(dir, script);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(
      file,
      'require("node:net").createServer().listen(0, "127.0.0.1", () => process.stdout.write("up\\n"));\n',
    );
    const child = spawn(process.execPath, [file], { cwd: dir, stdio: ["ignore", "pipe", "ignore"], env: childEnv() });
    await new Promise<void>((resolve, reject) => {
      child.stdout?.once("data", () => resolve());
      child.once("exit", () => reject(new Error(`${script} が listen する前に終わった`)));
    });
    return child;
  }
  const alive = (child: ChildProcess) => child.exitCode === null && child.signalCode === null;
  const exited = (child: ChildProcess) =>
    alive(child) ? new Promise<void>((resolve) => child.once("exit", () => resolve())) : Promise.resolve();

  it(
    "この作業場所の vite は止め、同じ作業場所で listen しているほかのプロセス（エディタやエージェント）は止めない",
    async () => {
      const { wt } = repoWithWorktree();
      const vite = await listener(wt, "node_modules/vite/bin/vite.js");
      const other = await listener(wt, "agent-session.cjs");
      try {
        const r = inDir(wt, "bash", [DEV_STOP, "--root", wt]);
        expect(r.status).toBe(0);
        expect(r.stdout).toContain(`PID ${vite.pid} を止めた`);
        await exited(vite);
        expect(alive(other)).toBe(true);
      } finally {
        vite.kill();
        other.kill();
      }
    },
    TEST_TIMEOUT,
  );

  it(
    "別の作業場所の vite は止めない",
    async () => {
      const { main, wt } = repoWithWorktree();
      const vite = await listener(wt, "node_modules/vite/bin/vite.js");
      try {
        const r = inDir(main, "bash", [DEV_STOP, "--root", main]);
        expect(r.status).toBe(0);
        expect(r.stdout).toContain("動いていない");
        expect(alive(vite)).toBe(true);
      } finally {
        vite.kill();
      }
    },
    TEST_TIMEOUT,
  );
});

describe("マージ済みの片づけ（prune.sh）", () => {
  /** PR の一覧を返すだけの偽の gh。 */
  function prune(cwd: string, prs: { branch: string; oid: string }[], args: string[] = [], extra = {}) {
    const dir = mkdtempSync(join(cwd, ".git", "prune-gh-"));
    const nodes = prs.map((p, i) => ({ number: i + 1, headRefName: p.branch, headRefOid: p.oid }));
    writeFileSync(join(dir, "prs.json"), JSON.stringify({ data: { repository: { b0: { nodes } } } }));
    writeFileSync(join(dir, "gh"), '#!/bin/sh\ncat "$WT_PRS"\n', { mode: 0o755 });
    return inDir(cwd, "bash", [PRUNE, "--no-fetch", ...args], {
      WT_GH: join(dir, "gh"),
      WT_PRS: join(dir, "prs.json"),
      ...extra,
    });
  }

  function removalFixture() {
    const { main, wt } = repoWithWorktree();
    onTestFinished(() => rmSync(dirname(main), { recursive: true, force: true }));
    const prs = [{ branch: "feat/1-trial", oid: git(main, "rev-parse", "feat/1-trial") }];
    const expectKept = (reason: string, extra: Record<string, string> = {}) => {
      for (const args of [["--dry-run"], []]) {
        const r = prune(main, prs, args, extra);
        expect(r.stderr).toContain(reason);
        expect(r.stderr).not.toContain("消す予定");
        expect(existsSync(wt)).toBe(true);
        expect(git(main, "branch", "--list", "feat/1-trial")).toContain("feat/1-trial");
      }
      const r = inDir(main, "bash", [REMOVE, wt], extra);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain(reason);
      expect(existsSync(wt)).toBe(true);
      expect(git(main, "branch", "--list", "feat/1-trial")).toContain("feat/1-trial");
    };
    return { main, wt, expectKept };
  }

  it.each(["personal-memos/メモ.md", ".env", ".env.local", ".claude/settings.local.json"])(
    "保護対象 %s を含む worktree を手動整理・自動整理・dry-run が残す",
    (file) => {
      const { wt, expectKept } = removalFixture();
      mkdirSync(dirname(join(wt, file)), { recursive: true });
      writeFileSync(join(wt, file), "ダミー");
      expectKept("手元のメモか設定");
      expect(readFileSync(join(wt, file), "utf8")).toBe("ダミー");
    },
    TEST_TIMEOUT,
  );

  it.each([
    ["lsof", "空", "プロセスの使用状況を確認できない"],
    ["lsof", "一部", "プロセスの使用状況を確認できない"],
    ["ls-files", "空", "手元のメモと設定を確認できない"],
    ["status", "空", "Git の状態を確認できない"],
  ])(
    "列挙失敗（%s の出力が%s）で worktree とブランチを残す",
    (command, output, reason) => {
      const { main, wt, expectKept } = removalFixture();
      const bin = join(main, ".git", "bin");
      mkdirSync(bin);
      const program = command === "lsof" ? "lsof" : "git";
      const script =
        program === "lsof"
          ? '#!/bin/sh\nif [ "$OUTPUT" = "一部" ]; then printf "p12345\\nn%s\\n" "$CHECK_WT"; fi\nexit 1\n'
          : '#!/bin/sh\nif [ "$3" = "$FAIL_GIT" ]; then exit 1; fi\nPATH="$ORIGINAL_PATH" exec git "$@"\n';
      writeFileSync(join(bin, program), script, { mode: 0o755 });
      const originalPath = process.env["PATH"] ?? "";
      expectKept(reason, {
        PATH: `${bin}:${originalPath}`,
        ORIGINAL_PATH: originalPath,
        FAIL_GIT: command,
        CHECK_WT: wt,
        OUTPUT: output,
      });
    },
    TEST_TIMEOUT,
  );

  it(
    "--dry-run は何も消さない",
    () => {
      const { main, wt } = repoWithWorktree();
      const r = prune(main, [{ branch: "feat/1-trial", oid: git(main, "rev-parse", "feat/1-trial") }], ["--dry-run"]);
      expect(r.stderr).toContain("消す予定: worktree");
      expect(existsSync(wt)).toBe(true);
    },
    TEST_TIMEOUT,
  );

  it(
    "マージ済みで誰も使っていなければ、worktree とブランチを消して戻し方を出す",
    () => {
      const { main, wt } = repoWithWorktree();
      mkdirSync(join(wt, "node_modules"));
      writeFileSync(join(wt, "node_modules", "fixture"), "");
      const sha = git(main, "rev-parse", "feat/1-trial");
      const r = prune(main, [{ branch: "feat/1-trial", oid: sha }]);
      expect(existsSync(wt)).toBe(false);
      expect(git(main, "branch", "--list", "feat/1-trial")).toBe("");
      expect(r.stderr).toContain(`git branch feat/1-trial ${sha}`);
    },
    TEST_TIMEOUT,
  );

  it(
    "マージ後に足したコミットがあれば残す",
    () => {
      const { main, wt } = repoWithWorktree();
      const merged = git(main, "rev-parse", "feat/1-trial");
      git(wt, "-c", "user.name=t", "-c", "user.email=t@localhost", "commit", "-q", "--allow-empty", "-m", "later");
      const r = prune(main, [{ branch: "feat/1-trial", oid: merged }]);
      expect(r.stderr).toContain("残す feat/1-trial");
      expect(existsSync(wt)).toBe(true);
    },
    TEST_TIMEOUT,
  );

  it(
    "追跡外のファイルがある worktree は、dry-run でも「消す予定」にせず残すと出す",
    () => {
      const { main, wt } = repoWithWorktree();
      writeFileSync(join(wt, "notes.md"), "x\n");
      const prs = [{ branch: "feat/1-trial", oid: git(main, "rev-parse", "feat/1-trial") }];
      for (const args of [["--dry-run"], []]) {
        const r = prune(main, prs, args);
        expect(r.stderr).toContain("残す feat/1-trial");
        expect(r.stderr).toContain("notes.md");
        expect(existsSync(wt)).toBe(true);
      }
    },
    TEST_TIMEOUT,
  );

  it(
    "GitHub に問い合わせられなければ何も消さない",
    () => {
      const { main, wt } = repoWithWorktree();
      const r = inDir(main, "bash", [PRUNE, "--no-fetch"], { WT_GH: "false" });
      expect(r.status).not.toBe(0);
      expect(existsSync(wt)).toBe(true);
    },
    TEST_TIMEOUT,
  );
});

describe("post-merge", () => {
  const hook = (cwd: string, extra: Record<string, string> = {}) =>
    inDir(cwd, "sh", ["-e", POST_MERGE], { CI: "", SKIP_WT_PRUNE: "", ...extra });
  const log = (main: string) => join(main, ".git", "wt-prune.log");

  async function waitFor(main: string, text: string): Promise<string> {
    for (let i = 0; i < 100; i++) {
      const s = existsSync(log(main)) ? readFileSync(log(main), "utf8") : "";
      if (s.includes(text)) return s;
      await new Promise((r) => setTimeout(r, 100));
    }
    return existsSync(log(main)) ? readFileSync(log(main), "utf8") : "";
  }

  it(
    "worktree の中では何もしない",
    () => {
      const { main, wt } = repoWithWorktree();
      expect(hook(wt).status).toBe(0);
      expect(existsSync(log(main))).toBe(false);
    },
    TEST_TIMEOUT,
  );

  it(
    "SKIP_WT_PRUNE=1 なら本体でも片づけを起動しない",
    () => {
      const { main } = repoWithWorktree();
      // 裏で起動してしまった場合も、ログができる前に検査を通過しないよう終了時に待つ。
      const r = inDir(main, "sh", ["-ec", 'trap wait EXIT; . "$0"', POST_MERGE], { CI: "", SKIP_WT_PRUNE: "1" });
      expect(r.status).toBe(0);
      expect(existsSync(log(main))).toBe(false);
    },
    TEST_TIMEOUT,
  );

  it(
    "片づけの終わりを待たずに抜け、結果はログに残る",
    async () => {
      const { main } = repoWithWorktree();
      // 遅い片づけの代わり。標準出力の付け替え忘れがあれば spawnSync がその分待つ＝エディタの pull が待つのと同じ。
      mkdirSync(join(main, "scripts", "worktree"), { recursive: true });
      writeFileSync(join(main, "scripts", "worktree", "prune.sh"), "sleep 3\necho slow-prune-done\n");
      const started = Date.now();
      expect(hook(main).status).toBe(0);
      expect(Date.now() - started).toBeLessThan(2000);
      expect(await waitFor(main, "slow-prune-done")).toContain("slow-prune-done");
    },
    TEST_TIMEOUT,
  );

  it(
    "片づけを利用者のシェル経由で起こす（gh のアカウントの切り替えを通す）",
    async () => {
      const { main } = repoWithWorktree();
      mkdirSync(join(main, "scripts", "worktree"), { recursive: true });
      writeFileSync(join(main, "scripts", "worktree", "prune.sh"), 'echo "gh=$GH_CONFIG_DIR"\n');
      // ~/.zshenv の代わり。シェルが起動時に環境を整え、渡されたコマンドを流す。
      const userShell = join(main, "user-shell");
      writeFileSync(userShell, '#!/bin/sh\nexport GH_CONFIG_DIR=from-user-shell\nexec /bin/sh "$@"\n', {
        mode: 0o755,
      });
      expect(hook(main, { SHELL: userShell }).status).toBe(0);
      expect(await waitFor(main, "gh=")).toContain("gh=from-user-shell");
    },
    TEST_TIMEOUT,
  );
});

describe("同時実行と参照の更新", () => {
  // Git・GitHub・セットアップはこの一時リポジトリだけで完結させる。
  function fixture() {
    const { main, wt } = repoWithWorktree();
    const base = dirname(main);
    onTestFinished(() => rmSync(base, { recursive: true, force: true }));
    const bin = join(base, "bin");
    mkdirSync(bin);
    const exe = (name: string, body: string) => writeFileSync(join(bin, name), "#!/bin/sh\n" + body, { mode: 0o755 });
    const oid = git(main, "rev-parse", "HEAD");
    git(main, "update-ref", "refs/remotes/origin/main", oid);
    const prs = {
      data: { repository: { b0: { nodes: [{ number: 1, headRefName: "feat/1-trial", headRefOid: oid }] } } },
    };
    writeFileSync(join(base, "prs.json"), JSON.stringify(prs));
    exe("gh", 'cat "$TMPDIR/prs.json"');
    exe("pnpm", 'echo setup >> "$TMPDIR/calls"');
    exe("cargo", "exit 0");
    writeFileSync(join(main, ".git/hooks/pre-commit"), "#!/bin/sh\n", { mode: 0o755 });
    const env = {
      TMPDIR: base,
      PATH: bin + ":" + process.env["PATH"],
      ORIGINAL_PATH: process.env["PATH"] ?? "",
      WT_GH: join(bin, "gh"),
      SKIP_WT_PRUNE: "",
      SINGLE_RUN_HELD: "",
    };
    const create = (name: string, extra = {}) =>
      inDir(main, "bash", [join(dirname(PRUNE), "create.sh"), name], { ...env, ...extra });
    return { main, wt, base, env, exe, oid, create };
  }

  it(
    "fetch に失敗したら整理を見送り、新しい作業場所は作れる",
    () => {
      const f = fixture();
      const result = inDir(f.main, "bash", [PRUNE], f.env);
      expect(result.status).not.toBe(0);
      expect(existsSync(f.wt)).toBe(true);
      expect(f.create("2-next").status).toBe(0);
      expect(existsSync(f.wt)).toBe(true);
      expect(git(f.main, "rev-parse", "feat/1-trial")).toBe(f.oid);
    },
    TEST_TIMEOUT,
  );

  it.each(["commit", "checkout"])(
    "照合直後に %s しても参照を保つ",
    (mode) => {
      const f = fixture();
      git(f.main, "worktree", "remove", f.wt);
      git(f.main, "-c", "user.name=t", "-c", "user.email=test@example.com", "commit", "--allow-empty", "-qm", "next");
      const advanced = git(f.main, "rev-parse", "HEAD");
      f.exe(
        "git",
        [
          'export PATH="$ORIGINAL_PATH"',
          'if [ "$3" = rev-parse ] && [ "$4" = refs/heads/feat/1-trial ]; then',
          '  git "$@" || exit 1',
          '  if [ "$MODE" = commit ]; then git -C "$2" update-ref "$4" HEAD; else git -C "$2" worktree add -q "$TMPDIR/other" feat/1-trial; fi',
          'else exec git "$@"; fi',
        ].join("\n"),
      );
      const config = join(f.base, "receive");
      writeFileSync(config, "[receive]\n  denyCurrentBranch = ignore\n  denyDeleteCurrent = ignore\n");
      const r = inDir(f.main, "bash", [PRUNE, "--no-fetch"], { ...f.env, MODE: mode, GIT_CONFIG_GLOBAL: config });
      expect(r.stderr).toContain("残す feat/1-trial");
      expect(git(f.main, "rev-parse", "feat/1-trial")).toBe(mode === "commit" ? advanced : f.oid);
    },
    TEST_TIMEOUT,
  );

  it(
    "同名で作り直すと main を追跡してしまう枝は worktree ごと残す",
    () => {
      const f = fixture();
      const config = join(f.base, "tracking");
      writeFileSync(config, '[branch "feat/1-trial"]\n  remote = origin\n  merge = refs/heads/main\n');
      const r = inDir(f.main, "bash", [PRUNE, "--no-fetch"], { ...f.env, GIT_CONFIG_GLOBAL: config });
      expect(r.status, r.stderr).toBe(0);
      expect(r.stderr).toContain("専用のブランチ設定");
      expect(existsSync(f.wt)).toBe(true);
    },
    TEST_TIMEOUT,
  );

  it(
    "同じ置き場の別のブランチには setup を実行しない",
    () => {
      const f = fixture();
      expect(f.create("fix-1-trial").status).not.toBe(0);
      expect(existsSync(join(f.base, "calls"))).toBe(false);
      expect(f.create("1-trial").status).toBe(0);
      expect(git(f.wt, "branch", "--show-current")).toBe("feat/1-trial");
      git(f.main, "branch", "docs/8-example");
      expect(f.create("8").status).toBe(0);
      expect(f.create("8").status).toBe(0);
      expect(f.create("temporary").status).toBe(0);
      expect(f.create("temporary").status).toBe(0);
    },
    TEST_TIMEOUT,
  );

  it(
    "同じ番号を同時に作った場合は一方だけが登録される",
    () => {
      const f = fixture();
      // 先に来た側を fetch に留め、両方が従来の重複検査を抜けるタイミングを作る。
      f.exe("git", 'if [ "$3" = fetch ]; then sleep 1; fi\nPATH="$ORIGINAL_PATH" exec git "$@"');
      const r = inDir(
        f.main,
        "bash",
        [
          "-c",
          [
            'bash "$1" 2-one > "$TMPDIR/first" & first=$!',
            'bash "$1" fix-2-two > "$TMPDIR/second" & second=$!',
            'ok=0; wait "$first" && ok=$((ok+1)); wait "$second" && ok=$((ok+1)); echo "$ok"',
          ].join("\n"),
          "test",
          join(dirname(PRUNE), "create.sh"),
        ],
        { ...f.env, SKIP_WT_PRUNE: "1" },
      );
      expect(r.stdout.trim()).toBe("1");
      expect(git(f.main, "branch", "--list", "*/2-*").split("\n")).toHaveLength(1);
    },
    TEST_TIMEOUT,
  );

  it.each(["記録なし", "壊れた記録", "置き場がファイル"])(
    "%s のロックでは有限時間で復帰し、枝を残す",
    (kind) => {
      const f = fixture();
      const lock = join(f.base, "sekigae-wt-prune.lock");
      if (kind === "置き場がファイル") writeFileSync(lock, "dummy");
      else {
        mkdirSync(lock);
        if (kind === "壊れた記録") writeFileSync(join(lock, "owner"), "bad");
      }
      // 実時間を待たず、旧版もプロセスの外の timeout まで回り続けないようにする。
      f.exe(
        "sleep",
        'n=$(cat "$TMPDIR/ticks" 2>/dev/null || echo 0); echo $((n+1)) > "$TMPDIR/ticks"; if [ "$n" -ge 15 ]; then kill -TERM "$PPID"; fi',
      );
      const r = inDir(f.main, "bash", [PRUNE, "--no-fetch"], f.env);
      expect(r.status).not.toBe(0);
      expect(r.stderr).toMatch(/\d+秒.*ロック/);
      expect(existsSync(lock)).toBe(true);
      expect(existsSync(f.wt)).toBe(true);
    },
    TEST_TIMEOUT,
  );

  it(
    "整理のロックが取れなくても新しい worktree を作る",
    () => {
      const f = fixture();
      mkdirSync(join(f.base, "sekigae-wt-prune.lock"));
      f.exe("sleep", "exit 0");
      f.exe("git", 'if [ "$3" = fetch ]; then exit 0; fi\nPATH="$ORIGINAL_PATH" exec git "$@"');
      const r = f.create("2-next");
      expect(r.status, r.stderr).toBe(0);
      expect(r.stderr).toContain("整理を見送る");
      expect(existsSync(f.wt)).toBe(true);
      expect(existsSync(r.stdout.trim())).toBe(true);
    },
    TEST_TIMEOUT,
  );

  it(
    "先行の整理が終了したら次がロックを取れる",
    () => {
      const f = fixture();
      const lock = join(f.base, "sekigae-wt-prune.lock");
      mkdirSync(lock);
      writeFileSync(join(lock, "owner"), `${process.pid} ${Math.floor(Date.now() / 1000)} fixture`);
      f.exe("sleep", 'rm "$TMPDIR/sekigae-wt-prune.lock/owner" && rmdir "$TMPDIR/sekigae-wt-prune.lock"');
      const r = inDir(f.main, "bash", [PRUNE, "--no-fetch", "--dry-run"], f.env);
      expect(r.status, r.stderr).toBe(0);
      expect(r.stderr).toContain("消す予定");
      expect(existsSync(lock)).toBe(false);
    },
    TEST_TIMEOUT,
  );
});
