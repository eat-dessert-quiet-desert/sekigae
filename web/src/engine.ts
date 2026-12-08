/**
 * Rust の計算（WebAssembly）を画面から呼ぶ口。卓分けの判断（範囲・釣り合い・評価・共有の文字列）は Rust が持ち、
 * ここは呼び出しと、表示に使う形への詰め替えと、計算時間の計測だけを行う。
 */
import init, {
  drawLottery,
  findPlan,
  Limits,
  openCode,
  tableSizes,
  type InitInput,
  type Sheet,
} from "./wasm/sekigae.js";

export interface Shape {
  readonly people: number;
  readonly tables: number;
  readonly rounds: number;
}

export interface Plan extends Shape {
  /** 卓番号の並び。`seats[round * people + person]`（どちらも 0 始まり）。 */
  readonly seats: Uint8Array;
  /** 2回以上同卓したペアの数。 */
  readonly repeatedPairs: number;
  readonly code: string;
}

/** 作った卓分けと、同じ種のくじ引き。 */
export interface Made {
  readonly plan: Plan;
  readonly lottery: Plan;
  readonly planMs: number;
  readonly lotteryMs: number;
}

export interface Range {
  readonly min: number;
  readonly max: number;
}

export interface Engine {
  readonly people: Range;
  readonly rounds: Range;
  tables(people: number): Range;
  tableSizes(people: number, tables: number): number[];
  make(shape: Shape, seed?: number): Made;
  /** 共有リンクの文字列を開く。開けなければ undefined。 */
  open(code: string): Plan | undefined;
}

function toPlan(sheet: Sheet): Plan {
  try {
    return {
      people: sheet.people,
      tables: sheet.tables,
      rounds: sheet.rounds,
      seats: sheet.seats,
      repeatedPairs: sheet.repeatedPairs,
      code: sheet.code,
    };
  } finally {
    sheet.free();
  }
}

function timed<T>(run: () => T): [T, number] {
  const start = performance.now();
  const value = run();
  return [value, performance.now() - start];
}

function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] ?? 0;
}

/** wasm を読み込む。テストでは wasm のバイト列を渡す。 */
export async function loadEngine(input?: InitInput): Promise<Engine> {
  await init(input === undefined ? undefined : { module_or_path: input });
  const maxCodeBytes = Limits.maxCodeBytes();
  const encoder = new TextEncoder();
  return {
    people: { min: Limits.peopleMin(), max: Limits.peopleMax() },
    rounds: { min: Limits.roundsMin(), max: Limits.roundsMax() },
    tables: (people) => ({ min: Limits.tablesMin(), max: Limits.tablesMax(people) }),
    tableSizes: (people, tables) => Array.from(tableSizes(people, tables)),
    make({ people, tables, rounds }, seed = randomSeed()) {
      const [lottery, lotteryMs] = timed(() => toPlan(drawLottery(people, tables, rounds, seed)));
      const [plan, planMs] = timed(() => toPlan(findPlan(people, tables, rounds, seed)));
      return { plan, lottery, planMs, lotteryMs };
    },
    open(code) {
      // まず UTF-16 の長さで絞り、短い文字列だけ UTF-8 のバイト数を測る。
      if (code.length > maxCodeBytes || encoder.encode(code).byteLength > maxCodeBytes) return undefined;
      try {
        return toPlan(openCode(code));
      } catch {
        return undefined;
      }
    },
  };
}

/** その回のその人の卓番号。 */
export function seatOf(plan: Plan, round: number, person: number): number {
  if (
    Number.isInteger(round) &&
    round >= 0 &&
    round < plan.rounds &&
    Number.isInteger(person) &&
    person >= 0 &&
    person < plan.people
  ) {
    const seat = plan.seats[round * plan.people + person];
    if (seat !== undefined) return seat;
  }
  throw new RangeError(`${round + 1} 回目の ${person + 1} 番は卓分けの外`);
}

/** 範囲に収める。 */
export function clamp(value: number, { min, max }: Range): number {
  return Math.min(max, Math.max(min, Math.trunc(value)));
}
