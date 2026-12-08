/**
 * 品質ゲートの部品をシェルで起こして確かめる。
 *
 * - レーンの中で前の工程が落ちて最後が通っても、レーンは非0で終わる（step の変数が local でないと消える）
 * - Node のメジャー版が違えば、工程を起こす前に落ちる
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { CHILD_TIMEOUT_MS, childEnv } from "./lib/child-env.ts";
import { REPO_ROOT } from "./lib/sources.ts";

const TMP = mkdtempSync(join(tmpdir(), "sekigae-gate test-"));
afterAll(() => rmSync(TMP, { recursive: true, force: true }));

const bash = (script: string, env: Record<string, string> = {}) =>
  spawnSync("bash", ["-c", script], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    env: childEnv(env),
    timeout: CHILD_TIMEOUT_MS,
  });

describe("step（scripts/lib/gate-step.sh）", () => {
  it("前の工程が落ちて最後が通るレーンは非0で終わり、呼ぶ側の変数を書き換えない", () => {
    const r = bash(
      [
        ". scripts/lib/gate-step.sh",
        "rc=0; name=keep; start=keep",
        "step first false || rc=1",
        "step last true || rc=1",
        'echo "rc=$rc name=$name start=$start"',
        "exit $rc",
      ].join("\n"),
      { LOGDIR: TMP },
    );
    expect(r.status).toBe(1);
    expect(r.stdout).toContain("rc=1 name=keep start=keep");
    expect(readFileSync(join(TMP, "first.rc"), "utf8").trim()).toBe("1");
    expect(readFileSync(join(TMP, "last.rc"), "utf8").trim()).toBe("0");
  });
});

describe("Node の版の検査（scripts/lib/gate-node.sh）", () => {
  const fakeNode = () => {
    const dir = mkdtempSync(join(TMP, "node-"));
    writeFileSync(join(dir, "node"), '#!/bin/sh\necho "$FIXTURE_NODE_VERSION"\n', { mode: 0o755 });
    return dir;
  };
  const check = (version: string) =>
    bash(". scripts/lib/gate-node.sh; check_node_major .nvmrc", {
      PATH: `${fakeNode()}:/usr/bin:/bin`,
      FIXTURE_NODE_VERSION: version,
    });
  const want = readFileSync(join(REPO_ROOT, ".nvmrc"), "utf8").trim();

  it("メジャー版が違えば落ちる", () => {
    const r = check("v22.0.0");
    expect(r.status).toBe(1);
    expect(r.stderr).toContain(`必要: ${want}.x`);
  });

  it("メジャー版が同じなら通る", () => {
    expect(check(`v${want}.9.9`).status).toBe(0);
  });
});
