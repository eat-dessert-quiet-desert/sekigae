---
paths:
  - "**/*.test.ts"
  - "crates/*/tests/**"
  - "tests/lib/**"
  - "vitest.config.ts"
  - "scripts/gate.sh"
  - "scripts/lib/**"
  - ".husky/**"
---

# テストと品質ゲート

- 置き場で層を分ける: 計算は `crates/`（`cargo test`。性質は proptest）、画面は `web/src/**/*.test.ts`（Vitest・happy-dom）、道具は `tests/`（`*.test.ts`＝node・`*.shell.test.ts`＝シェルを起こすもの）。
- 画面のテストは計算を偽物にせず、組んだ wasm を `test-engine.ts` で読む。テスト名は日本語で「何を確かめるか」を書く。
- 道具のテストでファイルを集めるなら `tests/lib/sources.ts`、子プロセスは `childEnv()` と `timeout` を付ける。自前で `readdirSync` しない。
- 走査テストには「空振りしていない」it（件数の下限と、陽性・陰性の見本）を置く。報告は `相対パス:行（理由）` の配列を `[]` と比べる。
- ゲートの工程を足すときは `scripts/gate.sh` と `tests/gate.test.ts` の `STEPS` を一緒に直す。CI のジョブは増やさない。
- 理由と層の表は `docs/testing.md`。
