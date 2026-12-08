/**
 * 品質ゲートの入口が1本で、CI と手で叩くときが同じ工程を回すことを固定する（docs/testing.md）。
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readSource, REPO_ROOT } from "./lib/sources.ts";

/** ゲートが回す工程。CI と手元で同じ。足すときは scripts/gate.sh とここを一緒に直す。 */
const STEPS = [
  "rust:fmt",
  "rust:clippy",
  "rust:test",
  "web:wasm",
  "web:typecheck",
  "lint",
  "web:test",
  "web:build",
  "web:dist",
  "typecheck",
  "test",
  "test:shell",
  "lockfile",
  "format:check",
];

const commandLines = (rel: string) =>
  readSource(rel)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "" && !l.startsWith("#"));

describe("品質ゲートの入口", () => {
  const gate = readSource("scripts/gate.sh");

  it("gate.sh が決めた工程を全部回す", () => {
    expect([...gate.matchAll(/^\s*(?:if )?step (\S+) /gm)].map((m) => m[1])).toEqual(STEPS);
  });

  it("gate.sh は工程を回す部品を読み、自前の step を持たない", () => {
    expect(gate).toContain(". scripts/lib/gate-step.sh");
    expect(gate).not.toMatch(/^\s*step\s*\(\)/m);
  });

  it("Node の版を、最初の工程より前に見る", () => {
    const check = gate.indexOf("check_node_major .nvmrc");
    expect(check).toBeGreaterThan(-1);
    expect(check).toBeLessThan(gate.search(/^\s*step /m));
  });

  it("push の前のフックは置かず（ゲートは CI と手で叩くとき）、commit の前は lint-staged だけ", () => {
    expect(existsSync(join(REPO_ROOT, ".husky", "pre-push"))).toBe(false);
    expect(commandLines(".husky/pre-commit")).toEqual(["pnpm exec lint-staged --no-stash"]);
  });

  it("画面の工程は、計算を WebAssembly に組んでから回す", () => {
    const wasm = gate.indexOf("step web:wasm");
    expect(gate.indexOf("step web:dist ")).toBeGreaterThan(gate.indexOf("step web:build "));
    for (const name of ["web:typecheck", "lint", "web:test", "web:build"]) {
      expect(gate.indexOf(`step ${name} `), name).toBeGreaterThan(wasm);
    }
  });

  it("手元では GATE_JOBS で絞り、CI では絞らない", () => {
    expect(gate).toMatch(/if \[ -n "\$\{CI:-\}" \]; then\n\s*GATE_JOBS=0\n\s*else\n\s*GATE_JOBS=\$\{GATE_JOBS:-2\}/);
    for (const name of ["CARGO_BUILD_JOBS", "RUST_TEST_THREADS", "RAYON_NUM_THREADS"]) {
      expect(gate).toContain(`${name}=$GATE_JOBS`);
    }
  });

  it("pnpm gate と CI も同じ gate.sh を回す", () => {
    const pkg = JSON.parse(readSource("package.json")) as { scripts: Record<string, string> };
    expect(pkg.scripts["gate"]).toBe("bash scripts/gate.sh");
    expect(readSource(".github/workflows/ci.yml")).toMatch(/^\s*run: pnpm gate\s*$/m);
  });
});

describe("vitest のワーカーの本数（vitest.config.ts）", () => {
  afterEach(() => vi.unstubAllEnvs());

  async function workers(env: Record<string, string>) {
    vi.resetModules();
    vi.stubEnv("CI", "");
    vi.stubEnv("GATE_JOBS", undefined);
    for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
    return (await import("../vitest.config.ts")).default.test?.maxWorkers;
  }

  it("ゲートの GATE_JOBS に従い、0 なら絞らない", async () => {
    expect(await workers({ GATE_JOBS: "2" })).toBe(2);
    expect(await workers({ GATE_JOBS: "0" })).toBe("100%");
  });

  it("手で叩いたときは 4 本、CI は絞らない", async () => {
    expect(await workers({})).toBe(4);
    expect(await workers({ CI: "true", GATE_JOBS: "2" })).toBe("100%");
  });
});
