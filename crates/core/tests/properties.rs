//! どの大きさでも守るべき性質を、ランダムな入力で確かめる。

use proptest::prelude::*;
use sekigae_core::limits::{PEOPLE_MAX, PEOPLE_MIN, ROUNDS_MAX, ROUNDS_MIN, TABLES_MIN, tables_max_for};
use sekigae_core::{Plan, Shape, code, lottery, lower_bound, optimize_with, score};

fn shapes() -> impl Strategy<Value = Shape> {
    (PEOPLE_MIN..=PEOPLE_MAX, ROUNDS_MIN..=ROUNDS_MAX)
        .prop_flat_map(|(people, rounds)| (Just(people), TABLES_MIN..=tables_max_for(people), Just(rounds)))
        .prop_map(|(people, tables, rounds)| Shape::new(people, tables, rounds).unwrap())
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(64))]

    #[test]
    fn 探した卓分けも制約を守り_くじ引き以下で_下限以上(shape in shapes(), seed in any::<u64>()) {
        let found = optimize_with(shape, seed, 20_000);
        // Plan は作った時点で制約を確かめている。並びから作り直しても通ることを見る。
        prop_assert!(Plan::from_seats(shape, found.seats().to_vec()).is_ok());
        let result = score(&found);
        let drawn = score(&lottery(shape, seed));
        prop_assert!(result.cost <= drawn.cost);
        prop_assert!(result.repeated_pairs <= drawn.repeated_pairs);
        prop_assert!(result.cost >= lower_bound(shape));
    }

    #[test]
    fn 共有の文字列は開き直すと同じ卓分け(shape in shapes(), seed in any::<u64>()) {
        let plan = lottery(shape, seed);
        prop_assert_eq!(code::decode(&code::encode(&plan)), Ok(plan));
    }

    #[test]
    fn どんな文字列を開いても落ちない(text in ".{0,80}") {
        let _ = code::decode(&text);
    }
}
