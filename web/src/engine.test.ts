import { describe, expect, it, vi } from "vitest";
import { seatOf, type Plan } from "./engine.ts";
import { testEngine } from "./test-engine.ts";
import * as wasm from "./wasm/sekigae.js";

const engine = await testEngine();

/** その回の卓ごとの人数を、多い順に並べる。 */
function sizesOf(plan: Plan, round: number): number[] {
  const sizes = Array.from({ length: plan.tables }, () => 0);
  for (let person = 0; person < plan.people; person++) sizes[seatOf(plan, round, person)]! += 1;
  return sizes.sort((a, b) => b - a);
}

describe("計算を呼ぶ口（engine.ts）", () => {
  it("範囲は Rust の上限をそのまま返し、卓数の上限は人数で変わる", () => {
    expect(engine.people).toEqual({ min: 4, max: 60 });
    expect(engine.rounds).toEqual({ min: 2, max: 10 });
    expect(engine.tables(9)).toEqual({ min: 2, max: 4 });
    expect(engine.tables(60).max).toBe(20);
  });

  it("Wasm の公開口は小数や範囲外の数を整数の人数・卓数・回数に読み替えない", () => {
    const wrap = 2 ** 32;
    for (const invalid of [4.5, NaN, Infinity, -Infinity, 4 + wrap, 4 - wrap]) {
      expect(() => wasm.Limits.tablesMax(invalid)).toThrow();
      expect(() => wasm.tableSizes(invalid, 2)).toThrow();
      expect(() => wasm.drawLottery(invalid, 2, 2, 0).free()).toThrow();
      expect(() => wasm.findPlan(invalid, 2, 2, 0).free()).toThrow();
    }
    for (const invalid of [2.5, 2 + wrap]) {
      expect(() => wasm.tableSizes(4, invalid)).toThrow();
      for (const make of [wasm.drawLottery, wasm.findPlan]) {
        expect(() => make(4, invalid, 2, 0).free()).toThrow();
        expect(() => make(4, 2, invalid, 0).free()).toThrow();
      }
    }
  });

  it("卓番号は有効な回と参加者だけに返し、隣の回を読まない", () => {
    const { plan } = engine.make({ people: 4, tables: 2, rounds: 2 }, 0);
    expect(seatOf(plan, 0, 0)).toBe(plan.seats[0]);
    expect(seatOf(plan, 1, 3)).toBe(plan.seats.at(-1));
    for (const [round, person] of [
      [0, 4],
      [1, -1],
      [-1, 4],
      [0.5, 0],
      [0, 0.5],
      [2, 0],
    ] as const) {
      expect(() => seatOf(plan, round, person)).toThrow(RangeError);
    }
  });

  it("最長の共有文字列は Wasm で開き、1バイトでも超えれば転送を省く", () => {
    const { code } = engine.make({ people: 60, tables: 20, rounds: 10 }, 0).lottery;
    const open = vi.spyOn(wasm, "openCode");
    try {
      expect(engine.open(code)?.code).toBe(code);
      expect(open).toHaveBeenCalledExactlyOnceWith(code);
      expect(engine.open(code + "0")).toBeUndefined();
      expect(engine.open(code.slice(0, -1) + "é")).toBeUndefined();
      expect(open).toHaveBeenCalledTimes(1);
    } finally {
      open.mockRestore();
    }
  });

  it("毎回、全員がちょうど1卓に座り、卓の人数の差は1以内", () => {
    const shape = { people: 23, tables: 5, rounds: 4 };
    const { plan, lottery } = engine.make(shape, 7);
    for (const made of [plan, lottery]) {
      expect(made.seats.length).toBe(shape.people * shape.rounds);
      for (let round = 0; round < shape.rounds; round++) {
        expect(sizesOf(made, round)).toEqual(engine.tableSizes(shape.people, shape.tables).sort((a, b) => b - a));
      }
    }
  });

  it("同じ種のくじ引きより重複ペアが多くならない", () => {
    for (const seed of [1, 2, 3]) {
      const { plan, lottery } = engine.make({ people: 30, tables: 6, rounds: 5 }, seed);
      expect(plan.repeatedPairs).toBeLessThanOrEqual(lottery.repeatedPairs);
    }
  });

  it("8人・3卓・8回で同卓が集中するくじ引きから始めても重複ペアを増やさない", () => {
    const { plan, lottery } = engine.make({ people: 8, tables: 3, rounds: 8 }, 0);
    expect(lottery.repeatedPairs).toBe(15);
    expect(plan.repeatedPairs).toBeLessThanOrEqual(lottery.repeatedPairs);
  });

  it("共有の文字列から同じ卓分けを開ける", () => {
    const { plan } = engine.make({ people: 12, tables: 3, rounds: 3 }, 11);
    const opened = engine.open(plan.code);
    expect(opened?.seats).toEqual(plan.seats);
    expect(opened?.repeatedPairs).toBe(plan.repeatedPairs);
  });

  it.each(["", "x", "1.12.3.3", "1.12.3.3.zzzz", "2.12.3.3.0", `1.999.3.3.${"0".repeat(10)}`])(
    "壊れた文字列 %j は開けず、例外も投げない",
    (code) => {
      expect(engine.open(code)).toBeUndefined();
    },
  );
});
