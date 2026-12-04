use crate::{Plan, Shape};

/// 卓分けの評価。どれも小さいほどよい。
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Score {
    /// 2回以上同卓したペアの数（画面に出す数）。
    pub repeated_pairs: u32,
    /// いちばん多く同卓したペアの回数。
    pub max_together: u32,
    /// 探索で小さくする量。ペアごとの「同卓した回数から2つ選ぶ組み合わせの数」の合計。
    /// 同卓の延べ回数は卓分けによらず一定なので、これを小さくすると同卓が多くのペアへ散り、3回目の同卓ほど重く数える。
    pub cost: u32,
}

/// ペアごとの同卓の回数（`n × n` の対称な表）。
pub(crate) fn together_counts(plan: &Plan) -> Vec<u8> {
    let people = plan.shape().people();
    let mut together = vec![0_u8; people * people];
    for row in plan.rounds() {
        for a in 0..people {
            for b in (a + 1)..people {
                if row[a] == row[b] {
                    together[a * people + b] += 1;
                    together[b * people + a] += 1;
                }
            }
        }
    }
    together
}

/// ペアごとの同卓の回数から評価を出す。
pub(crate) fn score_from_counts(people: usize, together: &[u8]) -> Score {
    let mut score = Score { repeated_pairs: 0, max_together: 0, cost: 0 };
    for a in 0..people {
        for b in (a + 1)..people {
            let m = u32::from(together[a * people + b]);
            if m >= 2 {
                score.repeated_pairs += 1;
            }
            score.max_together = score.max_together.max(m);
            score.cost += m * m.saturating_sub(1) / 2;
        }
    }
    score
}

/// 卓分けを評価する。
#[must_use]
pub fn score(plan: &Plan) -> Score {
    score_from_counts(plan.shape().people(), &together_counts(plan))
}

/// [`Score::cost`] がこれより小さくなる卓分けは無い、という下限。
///
/// 同卓の延べ回数（1回のペア数 × 回数）を全ペアへできるだけ均等に配ったときの値。
/// 実際にこの値に届く卓分けがあるとは限らない（届けば探索をそこで止める）。
#[must_use]
pub fn lower_bound(shape: Shape) -> u32 {
    let total = shape.pairs_per_round() * shape.rounds();
    let pairs = shape.all_pairs();
    let (each, extra) = (total / pairs, total % pairs);
    let c2 = |m: usize| m * m.saturating_sub(1) / 2;
    ((pairs - extra) * c2(each) + extra * c2(each + 1)) as u32
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn 総当たりの卓分けは重複が無い() {
        // 4人・2卓・3回で全ペアがちょうど1回ずつ同卓する。
        let shape = Shape::new(4, 2, 3).unwrap();
        let plan = Plan::from_seats(shape, vec![0, 0, 1, 1, 0, 1, 0, 1, 0, 1, 1, 0]).unwrap();
        assert_eq!(score(&plan), Score { repeated_pairs: 0, max_together: 1, cost: 0 });
        assert_eq!(lower_bound(shape), 0);
    }

    #[test]
    fn 同じ卓分けを繰り返すと重複を数える() {
        let shape = Shape::new(4, 2, 3).unwrap();
        let plan = Plan::from_seats(shape, vec![0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1]).unwrap();
        // 1-2 と 3-4 が3回ずつ。C(3,2)=3 が2ペアで6。
        assert_eq!(score(&plan), Score { repeated_pairs: 2, max_together: 3, cost: 6 });
    }

    #[test]
    fn 下限は同卓の延べ回数を均等に配った値() {
        // 6人・2卓・3回: 1回のペア数 6、延べ 18 を 15 ペアへ → 12 ペアが1回・3ペアが2回 → 3。
        assert_eq!(lower_bound(Shape::new(6, 2, 3).unwrap()), 3);
        // 12人・3卓・3回: 延べ 54 ≤ 66 なので 0。
        assert_eq!(lower_bound(Shape::new(12, 3, 3).unwrap()), 0);
    }
}
