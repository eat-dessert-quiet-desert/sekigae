//! 同じ人との同卓が少ない卓分けを、焼きなまし法で探す。
//!
//! 状態は全回の卓分け。1手は「ある回で、別の卓にいる2人を入れ替える」。入れ替えは各回の卓の人数を変えないので、
//! 制約（全員がちょうど1卓・人数差は最大1人）を探索の途中でも崩さない。
//! 1手の評価の差分は、入れ替える2人の卓の人数ぶんだけ数えれば出る（全体を数え直さない）。
//! 悪くなる手も温度に応じて受け入れ、局所解から抜ける。見つけたうちで最もよいものを返す。

use rand::rngs::SmallRng;
use rand::{RngExt, SeedableRng};

use crate::lottery::deal;
use crate::score::{lower_bound, score_from_counts, together_counts};
use crate::{Plan, Shape};

/// 参加者1人・1回あたりの手数。2,000 から 10,000 まで測り、手数を増やしても重複がほとんど減らなくなる手前で止めた
/// （上限の 60 人・10 卓・10 回で、手元のネイティブで約 80 ms）。
const ITERATIONS_PER_SEAT: usize = 4_000;
/// 手数の上限。
const ITERATIONS_MAX: usize = 2_400_000;
/// 始めの温度。評価が1〜2悪くなる手を半分ほど受け入れる。
const TEMPERATURE_START: f64 = 2.0;
/// 終わりの温度。悪くなる手をほぼ受け入れない。
const TEMPERATURE_END: f64 = 0.02;
/// 温度を更新する間隔（手数）。毎手 `powf` を呼ばない。
const COOLING_STEP: usize = 1_000;

/// その大きさで探す手数。
#[must_use]
pub fn iterations_for(shape: Shape) -> usize {
    (ITERATIONS_PER_SEAT * shape.people() * shape.rounds()).min(ITERATIONS_MAX)
}

/// 同じ `seed` のくじ引き（[`crate::lottery`]）から探し始め、[`iterations_for`] の手数だけ探す。
///
/// 返す卓分けの [`crate::Score::cost`] は、同じ `seed` のくじ引き以下になる。
#[must_use]
pub fn optimize(shape: Shape, seed: u64) -> Plan {
    optimize_with(shape, seed, iterations_for(shape))
}

/// 手数を指定して探す（測定とテスト用）。
///
/// # Panics
///
/// 内部の不変条件（入れ替えは各回の卓の人数を変えない）が崩れたときだけ。
#[must_use]
pub fn optimize_with(shape: Shape, seed: u64, iterations: usize) -> Plan {
    let mut rng = SmallRng::seed_from_u64(seed);
    let start = deal(shape, &mut rng);
    let mut state = State::new(start);
    let floor = lower_bound(shape);
    let mut best_cost = state.cost;
    let mut best = state.seats.clone();

    let mut temperature = TEMPERATURE_START;
    for i in 0..iterations {
        if best_cost == floor {
            break;
        }
        if i % COOLING_STEP == 0 {
            let progress = i as f64 / iterations as f64;
            temperature = TEMPERATURE_START * (TEMPERATURE_END / TEMPERATURE_START).powf(progress);
        }
        let mv = state.random_move(&mut rng);
        let delta = state.delta(mv);
        if delta <= 0 || rng.random::<f64>() < (-f64::from(delta) / temperature).exp() {
            state.apply(mv, delta);
            if state.cost < best_cost {
                best_cost = state.cost;
                best.clone_from(&state.seats);
            }
        }
    }
    Plan::from_seats(shape, best).expect("入れ替えは各回の卓の人数を変えない")
}

/// 1手: ある回で、別の卓にいる2人を入れ替える。
#[derive(Clone, Copy)]
struct Move {
    round: usize,
    a: usize,
    b: usize,
}

struct State {
    people: usize,
    tables: usize,
    /// `seats[round * people + person]` = 卓番号。
    seats: Vec<u8>,
    /// `members[round * tables + table]` = その卓の参加者。
    members: Vec<Vec<usize>>,
    /// `together[a * people + b]` = ペアの同卓の回数。
    together: Vec<u8>,
    cost: u32,
}

impl State {
    fn new(plan: Plan) -> Self {
        let shape = plan.shape();
        let (people, tables) = (shape.people(), shape.tables());
        let together = together_counts(&plan);
        let cost = score_from_counts(people, &together).cost;
        let seats = plan.into_seats();
        let mut members = vec![Vec::new(); shape.rounds() * tables];
        for (round, row) in seats.chunks_exact(people).enumerate() {
            for (person, &table) in row.iter().enumerate() {
                members[round * tables + usize::from(table)].push(person);
            }
        }
        Self { people, tables, seats, members, together, cost }
    }

    fn table_of(&self, round: usize, person: usize) -> usize {
        usize::from(self.seats[round * self.people + person])
    }

    fn random_move(&self, rng: &mut SmallRng) -> Move {
        let rounds = self.seats.len() / self.people;
        let round = rng.random_range(0..rounds);
        let a = rng.random_range(0..self.people);
        let ta = self.table_of(round, a);
        // a の卓を除いた卓から1つ選び、その卓の1人と入れ替える。
        let mut tb = rng.random_range(0..self.tables - 1);
        if tb >= ta {
            tb += 1;
        }
        let others = &self.members[round * self.tables + tb];
        let b = others[rng.random_range(0..others.len())];
        Move { round, a, b }
    }

    fn count(&self, x: usize, y: usize) -> i64 {
        i64::from(self.together[x * self.people + y])
    }

    /// 入れ替えたときの cost の差。回数 m のペアが m+1 になると +m、m-1 になると -(m-1)。
    fn delta(&self, Move { round, a, b }: Move) -> i32 {
        let ta = self.table_of(round, a);
        let tb = self.table_of(round, b);
        let mut d = 0_i64;
        for &x in &self.members[round * self.tables + ta] {
            if x != a {
                d += self.count(b, x) - (self.count(a, x) - 1);
            }
        }
        for &y in &self.members[round * self.tables + tb] {
            if y != b {
                d += self.count(a, y) - (self.count(b, y) - 1);
            }
        }
        d as i32
    }

    fn bump(&mut self, x: usize, y: usize, up: bool) {
        let (i, j) = (x * self.people + y, y * self.people + x);
        if up {
            self.together[i] += 1;
            self.together[j] += 1;
        } else {
            self.together[i] -= 1;
            self.together[j] -= 1;
        }
    }

    fn apply(&mut self, Move { round, a, b }: Move, delta: i32) {
        let ta = self.table_of(round, a);
        let tb = self.table_of(round, b);
        let ia = round * self.tables + ta;
        let ib = round * self.tables + tb;
        for k in 0..self.members[ia].len() {
            let x = self.members[ia][k];
            if x != a {
                self.bump(a, x, false);
                self.bump(b, x, true);
            }
        }
        for k in 0..self.members[ib].len() {
            let y = self.members[ib][k];
            if y != b {
                self.bump(b, y, false);
                self.bump(a, y, true);
            }
        }
        let pa = self.members[ia].iter().position(|&x| x == a).expect("a は自分の卓にいる");
        let pb = self.members[ib].iter().position(|&y| y == b).expect("b は自分の卓にいる");
        self.members[ia][pa] = b;
        self.members[ib][pb] = a;
        self.seats[round * self.people + a] = tb as u8;
        self.seats[round * self.people + b] = ta as u8;
        self.cost = self.cost.checked_add_signed(delta).expect("cost は負にならない");
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{lottery, score};

    #[test]
    fn 差分で数えた評価は数え直した評価と一致する() {
        let shape = Shape::new(14, 4, 5).unwrap();
        let mut rng = SmallRng::seed_from_u64(1);
        let mut state = State::new(deal(shape, &mut rng));
        for _ in 0..2_000 {
            let mv = state.random_move(&mut rng);
            let delta = state.delta(mv);
            state.apply(mv, delta);
        }
        let plan = Plan::from_seats(shape, state.seats.clone()).unwrap();
        assert_eq!(state.cost, score(&plan).cost);
        assert_eq!(state.together, together_counts(&plan));
    }

    #[test]
    fn 総当たりで済む大きさは重複を0にする() {
        let shape = Shape::new(4, 2, 3).unwrap();
        assert_eq!(score(&optimize(shape, 1)).repeated_pairs, 0);
    }

    /// 1回目を固定し（参加者の番号の付け替えで、どの卓分けも1回目をこの形にできる）、残りの回を総当たりして最小の cost を出す。
    fn exhaustive_floor(shape: Shape) -> u32 {
        let people = shape.people();
        let first: Vec<u8> = (0..people).map(|p| (p * shape.tables() / people) as u8).collect();
        let rows = balanced_rows(shape);
        let mut best = u32::MAX;
        let mut stack = vec![first];
        search(shape, &rows, &mut stack, &mut best);
        best
    }

    fn balanced_rows(shape: Shape) -> Vec<Vec<u8>> {
        let (people, tables) = (shape.people(), shape.tables());
        let total = tables.pow(people as u32);
        let mut sizes = shape.table_sizes();
        sizes.sort_unstable();
        (0..total)
            .map(|mut n| {
                (0..people)
                    .map(|_| {
                        let t = (n % tables) as u8;
                        n /= tables;
                        t
                    })
                    .collect::<Vec<u8>>()
            })
            .filter(|row| {
                let mut counts = vec![0; tables];
                for &t in row {
                    counts[usize::from(t)] += 1;
                }
                counts.sort_unstable();
                counts == sizes
            })
            .collect()
    }

    fn search(shape: Shape, rows: &[Vec<u8>], stack: &mut Vec<Vec<u8>>, best: &mut u32) {
        if stack.len() == shape.rounds() {
            let plan = Plan::from_seats(shape, stack.concat()).unwrap();
            *best = (*best).min(score(&plan).cost);
            return;
        }
        for row in rows {
            stack.push(row.clone());
            search(shape, rows, stack, best);
            stack.pop();
        }
    }

    #[test]
    fn 総当たりで確かめた最小値に届く() {
        for (people, tables, rounds) in [(6, 2, 3), (6, 2, 4), (6, 3, 3), (7, 2, 3), (8, 2, 4), (8, 4, 2)] {
            let shape = Shape::new(people, tables, rounds).unwrap();
            let floor = exhaustive_floor(shape);
            assert!(floor >= lower_bound(shape));
            for seed in 0..3 {
                assert_eq!(score(&optimize(shape, seed)).cost, floor, "{people}人・{tables}卓・{rounds}回 seed {seed}");
            }
        }
    }

    #[test]
    fn 同じ種のくじ引きより悪くならない() {
        let shape = Shape::new(30, 5, 6).unwrap();
        for seed in 0..5 {
            assert!(score(&optimize(shape, seed)).cost <= score(&lottery(shape, seed)).cost);
        }
    }
}
