/**
 * テストで計算（WebAssembly）を読み込む。ブラウザの fetch の代わりに、組んだ wasm のバイト列を渡す。
 * happy-dom の下では import.meta.url が file: でなくなるので、import.meta.dirname から辿る。
 * 先に `pnpm build:wasm`（品質ゲートは web:wasm）で web/src/wasm/ を作っておく。
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { loadEngine, type Engine } from "./engine.ts";

let engine: Promise<Engine> | undefined;

export function testEngine(): Promise<Engine> {
  engine ??= loadEngine(readFileSync(join(import.meta.dirname, "wasm", "sekigae_bg.wasm")));
  return engine;
}
