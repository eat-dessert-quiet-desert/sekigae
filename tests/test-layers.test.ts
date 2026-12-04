/**
 * テストの層を拡張子だけで決めていること（vitest.config.ts）と、全部のテストがどれかの層で走ることを固定する。
 * projects の include を書き換えて特定のテストが0件のまま緑になるのを防ぐ。
 */
import { matchesGlob } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { trackedTextFiles } from "./lib/sources.ts";

interface Project {
  test?: { name?: string; include?: string[]; exclude?: string[] };
}

async function projects(shell: boolean): Promise<Project[]> {
  vi.resetModules();
  if (shell) vi.stubEnv("VITEST_SHELL", "1");
  try {
    const config = (await import("../vitest.config.ts")).default;
    return (config.test?.projects ?? []) as Project[];
  } finally {
    vi.unstubAllEnvs();
  }
}

const runs = (project: Project, file: string) =>
  (project.test?.include ?? []).some((g) => matchesGlob(file, g)) &&
  !(project.test?.exclude ?? []).some((g) => matchesGlob(file, g));

const testFiles = trackedTextFiles()
  .map((f) => f.rel)
  .filter((rel) => /\.test\.tsx?$/.test(rel));

/** 置き場と拡張子から決まる層。 */
const expected = (file: string) =>
  file.startsWith("web/src/") ? "web" : file.endsWith(".shell.test.ts") ? "shell" : "node";

describe("テストの層", () => {
  it("node・web・shell の層にテストがある（空振りしていない）", () => {
    expect(testFiles.filter((f) => expected(f) === "node").length).toBeGreaterThan(5);
    expect(testFiles.filter((f) => expected(f) === "web").length).toBeGreaterThan(0);
    expect(testFiles.filter((f) => expected(f) === "shell").length).toBeGreaterThan(0);
  });

  it("全部のテストが、拡張子で決まるちょうど1つの層で走る", async () => {
    const all = await projects(true);
    const nameOf = (file: string) =>
      all
        .filter((p) => runs(p, file))
        .map((p) => p.test?.name)
        .join(",");
    expect(
      testFiles.filter((f) => nameOf(f) !== expected(f)).map((f) => `${f}（${nameOf(f) || "どの層でも走らない"}）`),
    ).toEqual([]);
  });

  it("shell の層は VITEST_SHELL のときだけ組む（pnpm test には混ぜない）", async () => {
    expect((await projects(false)).map((p) => p.test?.name)).toEqual(["node", "web"]);
    expect((await projects(true)).map((p) => p.test?.name)).toEqual(["node", "web", "shell"]);
  });

  it("層を作っていない拡張子を置かない", () => {
    expect(
      testFiles.filter((f) => !f.endsWith(".test.ts") || (f.startsWith("web/") && f.endsWith(".shell.test.ts"))),
      "テストは *.test.ts（画面は web/src/ に、道具は tests/ に）と、道具の *.shell.test.ts だけ（docs/testing.md）",
    ).toEqual([]);
  });

  it("全層 UTC で回る", () => {
    expect(process.env["TZ"]).toBe("UTC");
    expect(new Date(2026, 0, 1).getTimezoneOffset()).toBe(0);
  });
});
