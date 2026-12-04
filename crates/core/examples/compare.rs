//! 同じ入力で、くじ引きと探した卓分けを並べる。README と docs/algorithm.md の比較の表はこの出力。
//!
//!   cargo run --release -p sekigae-core --example compare
//!
//! 種を変えて数回ずつ回し、2回以上同卓したペアの数と計算時間の平均を出す。時間はこのマシンのネイティブの値で、
//! ブラウザ（WebAssembly）では 1.5 倍ほどかかる。

use std::time::Instant;

use sekigae_core::{Shape, lottery, optimize, score};

const SEEDS: u64 = 5;
const SHAPES: [(usize, usize, usize); 8] =
    [(12, 3, 3), (16, 4, 4), (20, 4, 5), (24, 6, 4), (30, 5, 6), (40, 8, 6), (48, 8, 8), (60, 10, 10)];

fn main() {
    println!("| 人数 | 卓数 | 回数 | くじ引き | 探した卓分け | 探した時間 |");
    println!("| ---: | ---: | ---: | ---: | ---: | ---: |");
    for (people, tables, rounds) in SHAPES {
        let shape = Shape::new(people, tables, rounds).expect("表の大きさは範囲の内側");
        let (mut drawn, mut found, mut millis) = (0, 0, 0.0);
        for seed in 0..SEEDS {
            drawn += score(&lottery(shape, seed)).repeated_pairs;
            let start = Instant::now();
            let plan = optimize(shape, seed);
            millis += start.elapsed().as_secs_f64() * 1000.0;
            found += score(&plan).repeated_pairs;
        }
        let n = SEEDS as f64;
        println!(
            "| {people} | {tables} | {rounds} | {:.1} 組 | {:.1} 組 | {:.0} ms |",
            f64::from(drawn) / n,
            f64::from(found) / n,
            millis / n
        );
    }
}
