---
paths:
  - "web/**"
  - "vite.config.ts"
  - "wrangler.jsonc"
---

# 画面（TypeScript・Vite・Tailwind）

- スマホの幅（390px）で先に作る。見た目は Tailwind のクラスで書き、`style.css` にはテーマと土台だけを置く。
- 文字で説明しない（CLAUDE.md「画面の作り方」）。説明文・副ラベルを足したくなったら、配置・大きさ・色・アイコンで伝えられないかを先に考える。
- 卓分けの判断を TypeScript に書かない。範囲・人数の配分・評価・文字列の検証は `engine.ts` 経由で Rust から受け取る。
- フレームワークは入れていない（素の DOM と `view/dom.ts` の `h()`）。部品を足すときは `view/` に置き、`innerHTML` に文字列を入れない。
- 外部への通信・解析タグ・外部のフォントや CDN を足さない（`public/_headers` の CSP が `'self'` に絞っている）。
- アイコンは lucide。押せるものは 44px 以上、押した・選んだ・使えないを見た目で返す。
- 生成物の `src/wasm/` は手で直さない（`pnpm build:wasm` が出す）。
- テストは `src/**/*.test.ts`（happy-dom）。`pnpm test:web` の前に `pnpm build:wasm`。
