use rand::SeedableRng;
use rand::rngs::SmallRng;
use rand::seq::SliceRandom;

use crate::{Plan, Shape};

/// 比べる相手にする単純なくじ引き。回ごとに全員を混ぜて、A 卓から順に1人ずつ配る。
///
/// 同じ `seed` なら同じ結果になる。[`crate::optimize`] は同じ `seed` のくじ引きから探し始める。
#[must_use]
pub fn lottery(shape: Shape, seed: u64) -> Plan {
    let mut rng = SmallRng::seed_from_u64(seed);
    deal(shape, &mut rng)
}

pub(crate) fn deal(shape: Shape, rng: &mut SmallRng) -> Plan {
    let (people, tables) = (shape.people(), shape.tables());
    let mut seats = vec![0_u8; people * shape.rounds()];
    let mut order: Vec<usize> = (0..people).collect();
    for row in seats.chunks_exact_mut(people) {
        order.shuffle(rng);
        for (i, &person) in order.iter().enumerate() {
            row[person] = (i % tables) as u8;
        }
    }
    Plan::from_seats(shape, seats).expect("配り方から、各回の卓の人数差は最大1人になる")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn 同じ種なら同じ結果() {
        let shape = Shape::new(12, 3, 3).unwrap();
        assert_eq!(lottery(shape, 7), lottery(shape, 7));
        assert_ne!(lottery(shape, 7), lottery(shape, 8));
    }
}
