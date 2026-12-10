/**
 * 道具の版の真実源が1箇所ずつで、ほかが食い違っていないこと。
 *
 * - Rust: rust-toolchain.toml の channel。Cargo.toml の rust-version はその「メジャー.マイナー」
 * - wasm-bindgen の CLI: Cargo.lock の wasm-bindgen と同じ版（違うと出力を読めない）。CI は版を書かずに Cargo.lock から取る
 * - Node: package.json の devEngines.runtime。engines は同じ範囲、.nvmrc はそのメジャー
 */
import { describe, expect, it } from "vitest";
import { readSource } from "./lib/sources.ts";

const toml = (text: string, key: string) => new RegExp(`^${key}\\s*=\\s*"([^"]+)"`, "m").exec(text)?.[1];

describe("道具の版", () => {
  it("Cargo.toml の rust-version は rust-toolchain.toml の channel と同じメジャー.マイナー", () => {
    const channel = toml(readSource("rust-toolchain.toml"), "channel");
    expect(channel).toMatch(/^\d+\.\d+\.\d+$/);
    expect(toml(readSource("Cargo.toml"), "rust-version")).toBe(channel?.split(".").slice(0, 2).join("."));
  });

  it("rust-toolchain.toml が WebAssembly の target と、ゲートが使う rustfmt・clippy を入れる", () => {
    const text = readSource("rust-toolchain.toml");
    expect(text).toMatch(/targets = \[[^\]]*"wasm32-unknown-unknown"/);
    expect(text).toMatch(/components = \[[^\]]*"rustfmt"/);
    expect(text).toMatch(/components = \[[^\]]*"clippy"/);
  });

  it("Cargo.lock に wasm-bindgen が1つだけあり、CI は版を書かずにそこから入れる", () => {
    const lock = readSource("Cargo.lock");
    expect([...lock.matchAll(/^name = "wasm-bindgen"$/gm)].length).toBe(1);
    const ci = readSource(".github/workflows/ci.yml");
    expect(ci).toContain("scripts/lib/wasm-bindgen-version.sh");
    expect(ci).not.toMatch(/wasm-bindgen-cli[^\n]*\d+\.\d+\.\d+/);
  });

  it("engines と devEngines.runtime は同じ最低修正版を持ち、.nvmrc のメジャーに収まる", () => {
    const pkg = JSON.parse(readSource("package.json")) as {
      engines: { node: string };
      devEngines: { runtime: { version: string } };
    };
    const major = readSource(".nvmrc").trim();
    expect(major).toMatch(/^\d+$/);
    expect(pkg.devEngines.runtime.version).toMatch(new RegExp(`^\\^${major}\\.\\d+\\.\\d+$`));
    expect(pkg.engines.node).toBe(pkg.devEngines.runtime.version);
  });

  it("版を留めている npm の依存は、Dependabot のメジャー更新から外してある", () => {
    const pkg = JSON.parse(readSource("package.json")) as {
      devDependencies: Record<string, string>;
    };
    // @types/node は Node の版に、typescript は 6.0（docs/testing.md「決めたこと」）に留める。
    const nodeMajor = readSource(".nvmrc").trim();
    expect(pkg.devDependencies["@types/node"]).toMatch(new RegExp(`^\\^${nodeMajor}\\.`));
    expect(pkg.devDependencies["typescript"]).toMatch(/^~6\.0\./);

    const npm = readSource(".github/dependabot.yml")
      .split(/^ {2}- package-ecosystem: /m)
      .find((s) => s.startsWith("npm"));
    for (const name of ["@types/node", "typescript"]) {
      expect(npm, name).toMatch(
        new RegExp(
          `- dependency-name: "${name.replace("/", "\\/")}"\\n\\s+update-types: \\["version-update:semver-major"\\]`,
        ),
      );
    }
  });
});
