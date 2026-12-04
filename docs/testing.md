# 何をどれで確かめるか

規約は文章ではなく「破ったら落ちる検査」で持ち、その検査を push の前と CI で同じように回す。ここは層の分け方・ゲートの工程・重さ・手で流す確認の時機をまとめた1枚。

## テストの層

| 置き場                     | 回し方            | 中身                                                                                      |
| -------------------------- | ----------------- | ----------------------------------------------------------------------------------------- |
| `crates/core/src/`（単体） | `cargo test`      | 計算の部品。小さな大きさでは全探索の最適値と比べる                                        |
| `crates/core/tests/`       | `cargo test`      | 卓分けの性質（proptest）: 全員1卓・人数の差・くじ引き以上・下限・文字列の往復・壊れた入力 |
| `web/src/**/*.test.ts`     | `pnpm test:web`   | 画面の部品と計算の口。Vitest・happy-dom。組んだ wasm を読む（先に `pnpm build:wasm`）     |
| `tests/**/*.test.ts`       | `pnpm test`       | 道具のロジックと走査テスト（ソースを読んで規約違反を落とすもの）                          |
| `tests/**/*.shell.test.ts` | `pnpm test:shell` | フック・worktree・ゲートのスクリプトをシェルごと起こすもの                                |

- vitest の層は置き場と拡張子だけで決める（`vitest.config.ts`）。層の無い置き方をすると `tests/test-layers.test.ts` が落ちる。
- 全層 UTC で回す。
- 道具の走査テストのファイルの集め方は `tests/lib/sources.ts`、子プロセスの env と打ち切りは `tests/lib/child-env.ts` の1箇所に寄せる。
- 各走査テストには「空振りしていない」it（件数の下限と、陽性・陰性の見本）を置く。報告は `相対パス:行（理由）` の配列で、直し方は失敗の文に書く。

## 品質ゲート（`scripts/gate.sh`）

push の前（`.husky/pre-push`）・手で叩くとき（`pnpm gate`）・CI（`quality-gate`）が同じスクリプトを回す。

| レーン | 工程（直列）                                           | 分けた理由                                                          |
| ------ | ------------------------------------------------------ | ------------------------------------------------------------------- |
| A      | rust:fmt → rust:clippy → rust:test                     | 計算。`target/` を使う                                              |
| B      | web:wasm → web:typecheck → lint → web:test → web:build | 画面。最初に wasm を組む（`target/wasm`。A とロックを取り合わない） |
| C      | typecheck → test → test:shell                          | 道具                                                                |
| D      | lockfile → format:check                                | 誰とも競合しない                                                    |

- 最初に Node のメジャー版を `.nvmrc` と比べ、違えば工程を起こす前に落ちる。
- 先に落ちた工程で打ち切らず、落ちた工程のログだけをまとめて出す。web:wasm が落ちたときだけ、B の残りを回さない（古い出力で紛らわしく落ちるため）。
- 手元だけ lint と format:check に `--cache` を付ける。CI は全ファイルを見る。
- vitest のワーカーは、ゲートの中では `GATE_JOBS` の本数、手で叩いたときは 4 本、CI は絞らない（`vitest.config.ts`）。
- commit の前（`.husky/pre-commit`）は lint-staged（eslint・prettier・rustfmt）だけ。

## 重さ

手元では `GATE_JOBS`（既定 2）で絞る。同時に走らせるレーンを2つまでにし、cargo・Rust のテスト・vitest・Vite のビルドが使うスレッドも2本にし、優先度を下げる（nice）。
全部を並列にすると短い間に CPU を使い切ってファンが回り、手元の作業が重くなるため。CI は絞らない。

| `GATE_JOBS`       | 手元の実測（Rust のキャッシュあり） | 使い方                                    |
| ----------------- | ----------------------------------- | ----------------------------------------- |
| 2（既定）         | 約 30 秒                            | push の前・ふだんの `pnpm gate`           |
| 1                 | 約 75 秒                            | もっと静かにしたいとき（レーンを1つずつ） |
| 0（絞らない・CI） | 約 20 秒                            | 急ぐとき `GATE_JOBS=0 pnpm gate`          |

- どの設定でも CPU の延べ時間は同じ（約 25 秒ぶん）で、絞るとそれを長い時間に薄く広げる。いちばん長い工程は test:shell（約 18 秒。待ちが多く、絞っても延びない）。
- 新しい worktree の最初は、Rust を一から組む分（clippy・テスト・LTO つきの wasm）が十数秒増える。worktree ごとに `target/` を持つため。
- メモリは多いときで 700 MB ほど。

## 手で流す確認

画面を変えた回は skill `verify-ui`（スマホの幅のブラウザで押す。項目は PR テンプレートの「画面を変えたとき」）。
計算を変えた回は `pnpm compare` の前後の表を PR に貼る。

## 決めたこと

- **道具も画面も TypeScript は 6.0。** 7.0（Go 実装）には従来の JS API が無く、typescript-eslint と走査テストの土台が動かない。画面だけ別の版にするほどの利点が無い。
- **lint-staged は `--no-stash` で回す。** 既定では退避を `git stash` に積むが、stash は全 worktree で共有している。
- **画面のテストは計算を偽物にしない。** 偽物にすると、Rust の判断と画面の前提がずれても緑になる。
