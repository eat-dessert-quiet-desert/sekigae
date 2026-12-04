/**
 * 公開（scripts/release.sh・`pnpm release`）が、公開先のアカウントを手元の環境変数で明示しないと公開しないこと。
 *
 * 明示しないと、wrangler はログインしているアカウントへ確認なしで公開する（別のアカウントへ公開してしまったことがある）。
 * pnpm と wrangler は偽物にし、呼ばれたかどうかと引数を記録して確かめる。値は出力しない。
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CHILD_TIMEOUT_MS, childEnv } from "./lib/child-env.ts";
import { REPO_ROOT } from "./lib/sources.ts";

const RELEASE = join(REPO_ROOT, "scripts/release.sh");
const TOKEN = "fixture-token-must-never-be-printed";
const ACCOUNT = "fixture-account-id";

function release(env: Record<string, string>) {
  const bin = mkdtempSync(join(tmpdir(), "sekigae-release-"));
  const log = join(bin, "calls.log");
  for (const name of ["pnpm", "wrangler"]) {
    writeFileSync(join(bin, name), `#!/bin/sh\necho "${name} $*" >> "${log}"\n`, { mode: 0o755 });
  }
  const r = spawnSync("bash", [RELEASE], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    timeout: CHILD_TIMEOUT_MS,
    env: childEnv({ PATH: `${bin}:/usr/bin:/bin`, CLOUDFLARE_ACCOUNT_ID: "", CLOUDFLARE_API_TOKEN: "", ...env }),
  });
  const calls = existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : [];
  return { status: r.status, output: r.stdout + r.stderr, calls };
}

describe("公開（scripts/release.sh）", () => {
  it.each([
    ["どちらも無い", {}],
    ["アカウント ID だけ", { CLOUDFLARE_ACCOUNT_ID: ACCOUNT }],
    ["トークンだけ", { CLOUDFLARE_API_TOKEN: TOKEN }],
  ])("%s なら、ビルドも公開もせずに止まり、値を出さない", (_, env) => {
    const r = release(env);
    expect(r.status).not.toBe(0);
    expect(r.calls).toEqual([]);
    expect(r.output).toContain("CLOUDFLARE_ACCOUNT_ID");
    expect(r.output).not.toContain(TOKEN);
  });

  it("両方あれば、ビルドしてから公開し、値を出さない", () => {
    const r = release({ CLOUDFLARE_ACCOUNT_ID: ACCOUNT, CLOUDFLARE_API_TOKEN: TOKEN });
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
});
