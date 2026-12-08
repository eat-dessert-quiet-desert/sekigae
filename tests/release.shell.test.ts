/**
 * 公開（scripts/release.sh・`pnpm release`）が、公開先のアカウント ID を明示しないと公開しないこと。
 *
 * 明示しないと、wrangler はログインしているアカウントへ確認なしで公開する（別のアカウントへ公開してしまったことがある）。
 * 値はシェルの環境変数か、頂点の .env・.env.local から取る。トークンは任意（無ければ wrangler のログインを使う）。
 *
 * スクリプトは一時ディレクトリへ写して流す（手元の本物の .env を読まない・書かないため）。
 * pnpm と wrangler は偽物にし、呼ばれたかどうかと引数を記録して確かめる。値は出力しない。
 */
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { CHILD_TIMEOUT_MS, childEnv } from "./lib/child-env.ts";
import { REPO_ROOT } from "./lib/sources.ts";

const TOKEN = "fixture-token-must-never-be-printed";
const ACCOUNT = "a".repeat(32);
const NAMES = ["CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN", "CF_ACCOUNT_ID"] as const;

function release(env: Record<string, string>, files: Record<string, string> = {}) {
  const root = mkdtempSync(join(tmpdir(), "sekigae-release-"));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "scripts"));
  copyFileSync(join(REPO_ROOT, "scripts/release.sh"), join(root, "scripts/release.sh"));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(root, name), text);
  const bin = join(root, "bin");
  mkdirSync(bin);
  const log = join(root, "calls.log");
  for (const name of ["pnpm", "wrangler"]) {
    const check =
      name === "pnpm"
        ? 'printf "CLOUDFLARE_ACCOUNT_ID=%s\\n" "$OTHER_ACCOUNT" > .env.local'
        : '[ "$CLOUDFLARE_ACCOUNT_ID" = "$EXPECTED_ACCOUNT" ] || exit 9';
    writeFileSync(join(bin, name), `#!/bin/sh\necho "${name} $*" >> "$CALL_LOG"\n${check}\n`, { mode: 0o755 });
  }
  // 手元のシェルにある値を持ち込まない。空文字で上書きすると .env の値より勝つので、`env -u` で消す。
  const unset = NAMES.filter((name) => !(name in env)).flatMap((name) => ["-u", name]);
  const r = spawnSync("env", [...unset, "bash", join(root, "scripts/release.sh")], {
    cwd: root,
    encoding: "utf8",
    timeout: CHILD_TIMEOUT_MS,
    env: childEnv({
      CALL_LOG: log,
      EXPECTED_ACCOUNT: ACCOUNT,
      OTHER_ACCOUNT: "b".repeat(32),
      PATH: `${bin}:${dirname(process.execPath)}:/usr/bin:/bin`,
      ...env,
    }),
  });
  const calls = existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : [];
  return { status: r.status, output: r.stdout + r.stderr, calls };
}

describe("公開（scripts/release.sh）", () => {
  it.each([
    ["どちらも無い", {}, {}],
    ["形式が不正", { CLOUDFLARE_ACCOUNT_ID: "invalid" }, {}],
    ["トークンだけ", { CLOUDFLARE_API_TOKEN: TOKEN }, {}],
    ["アカウント ID が空", { CLOUDFLARE_ACCOUNT_ID: "" }, {}],
    ["トークンだけを .env に置いた", {}, { ".env": `CLOUDFLARE_API_TOKEN=${TOKEN}\n` }],
  ])("%s なら、ビルドも公開もせずに止まり、値を出さない", (_, env, files) => {
    const r = release(env, files);
    expect(r.status).not.toBe(0);
    expect(r.calls).toEqual([]);
    expect(r.output).toContain("CLOUDFLARE_ACCOUNT_ID");
    expect(r.output).not.toContain(TOKEN);
  });

  it.each([
    ["環境変数にアカウント ID だけ", { CLOUDFLARE_ACCOUNT_ID: ACCOUNT }, {}],
    ["シェルが優先", { CLOUDFLARE_ACCOUNT_ID: ACCOUNT }, { ".env.local": "CLOUDFLARE_ACCOUNT_ID=invalid" }],
    [
      ".env.local が優先",
      {},
      { ".env": "CLOUDFLARE_ACCOUNT_ID=invalid", ".env.local": `CLOUDFLARE_ACCOUNT_ID=${ACCOUNT}` },
    ],
    ["環境変数に両方", { CLOUDFLARE_ACCOUNT_ID: ACCOUNT, CLOUDFLARE_API_TOKEN: TOKEN }, {}],
    ["アカウント ID を .env に置いた", {}, { ".env": `CLOUDFLARE_ACCOUNT_ID=${ACCOUNT}\n` }],
    ["両方を .env に置いた", {}, { ".env": `CLOUDFLARE_ACCOUNT_ID=${ACCOUNT}\nCLOUDFLARE_API_TOKEN=${TOKEN}\n` }],
    ["アカウント ID を .env.local に置いた", {}, { ".env.local": `CLOUDFLARE_ACCOUNT_ID="${ACCOUNT}"\n` }],
  ])("%s なら、ビルドしてから公開し、値を出さない", (_, env, files) => {
    const r = release(env, files);
    expect(r.status).toBe(0);
    expect(r.calls).toEqual(["pnpm run build", "wrangler deploy"]);
    expect(r.output).not.toContain(TOKEN);
    expect(r.output).not.toContain(ACCOUNT);
  });

  it("pnpm release はこのスクリプトを通す（wrangler deploy を直に呼ばない）", () => {
    const pkg = JSON.parse(readFileSync(join(REPO_ROOT, "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    expect(pkg.scripts["release"]).toBe("bash scripts/release.sh");
  });

  it(".env の雛形はコミットされ、値は空", () => {
    const example = readFileSync(join(REPO_ROOT, ".env.example"), "utf8");
    const entries = example
      .split("\n")
      .filter((line) => /^\s*[A-Z_]+=/.test(line))
      .map((line) => line.trim());
    expect(entries).toEqual(["CLOUDFLARE_ACCOUNT_ID=", "CLOUDFLARE_API_TOKEN="]);
  });
});
