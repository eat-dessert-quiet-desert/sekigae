/**
 * 画面のビルド。web/ を根にして、出力を dist/ に置く（wrangler.jsonc の assets がここを配る）。
 * 計算は web/src/wasm/（scripts/build-wasm.sh が出す）を読む。
 */
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({
  root: "web",
  publicDir: "public",
  plugins: [tailwindcss()],
  worker: { format: "es" },
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    // インラインのスクリプトを出さない（_headers の CSP で script-src を 'self' に絞っているため）。
    modulePreload: { polyfill: false },
  },
  server: { host: "localhost" },
  preview: { host: "localhost" },
});
