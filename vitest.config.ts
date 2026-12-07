/**
 * vitest の層。層は置き場と拡張子だけで決める（置き場で迷わせない）。詳しくは docs/testing.md。
 *
 *   `web/src/**\/*.test.ts` … 画面（happy-dom）。計算の WebAssembly を組んでから回す。`pnpm test:web`
 *   `*.test.ts`             … リポジトリの道具（node。ロジックと走査テスト）。`pnpm test`
 *   `*.shell.test.ts`       … フック・worktree・ゲートのスクリプトをシェルごと起こすもの。`pnpm test:shell`（VITEST_SHELL=1 のときだけ組む）
 *
 * 計算そのもの（Rust）のテストは crates/ が持ち、`cargo test` で回す。
 */
import { defineConfig } from "vitest/config";

const SHELL = Boolean(process.env["VITEST_SHELL"]);

/**
 * どの層からも外すもの。vitest の glob は `.` で始まるディレクトリにも入るので、
 * タスクごとの worktree（別ブランチの丸ごとの写し）を外さないと他人のテストまで走る。
 */
const EXCLUDE = [
  "**/node_modules/**",
  ".claude/worktrees/**",
  "scratch/**",
  "personal-memos/**",
  "dist/**",
  "target/**",
  "test-results/**",
  "playwright-report/**",
  ".idea/**",
  ".vscode/**",
];

const WEB = "web/src/**/*.test.ts";

/**
 * ワーカーの本数。CI は絞らない。手元の品質ゲートは GATE_JOBS（scripts/gate.sh が渡す。0 は絞らない）、
 * 手で叩いたときは 4 本（ほかの作業と並ぶため）。
 */
function maxWorkers(): number | string {
  if (process.env["CI"]) return "100%";
  const jobs = Number(process.env["GATE_JOBS"] ?? Number.NaN);
  if (jobs === 0) return "100%";
  return Number.isInteger(jobs) && jobs > 0 ? jobs : 4;
}

export default defineConfig({
  test: {
    env: { TZ: "UTC" },
    maxWorkers: maxWorkers(),
    projects: [
      {
        extends: true,
        test: {
          name: "node",
          include: ["**/*.test.ts"],
          exclude: [...EXCLUDE, "**/*.shell.test.ts", WEB],
        },
      },
      {
        extends: true,
        test: { name: "web", include: [WEB], exclude: EXCLUDE, environment: "happy-dom" },
      },
      ...(SHELL ? [{ extends: true, test: { name: "shell", include: ["**/*.shell.test.ts"], exclude: EXCLUDE } }] : []),
    ],
  },
});
