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
/// 同卓の延べ回数を全ペアに均等に配る制約と、2回とも同卓するペアが各回の組に生じる制約を使う。
#[must_use]
pub fn lower_bound(shape: Shape) -> u32 {
    let by_pair = balanced_pair_count(shape.pairs_per_round() * shape.rounds(), shape.all_pairs());
    // ある2回に座る卓の組は 卓数² 通り。同じ組の2人は、この回の組について cost にちょうど1を足す。
    let by_round_pair = choose_two(shape.rounds()) * balanced_pair_count(shape.people(), shape.tables().pow(2));
    by_pair.max(by_round_pair) as u32
}

fn choose_two(n: usize) -> usize {
    n * n.saturating_sub(1) / 2
}

fn balanced_pair_count(total: usize, groups: usize) -> usize {
    let (each, extra) = (total / groups, total % groups);
    (groups - extra) * choose_two(each) + extra * choose_two(each + 1)
}

/// (重複ペア数, cost) の下限。1組が cost に足せるのは最大でも全回同卓したときの C(回数, 2)。
pub(crate) fn result_lower_bound(shape: Shape) -> (u32, u32) {
    let cost = lower_bound(shape);
    (cost.div_ceil(choose_two(shape.rounds()) as u32), cost)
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
    fn 下限は同卓の延べ回数と各回の卓の組み合わせの両方で制約される() {
        // 4人・2卓・6回: 延べ12回を6ペアへ分けると、全ペアが2回ずつで cost は6。
        assert_eq!(lower_bound(Shape::new(4, 2, 6).unwrap()), 6);
        // 2 回分の卓番号の組は 9 通り。12 人を分けると各回の組に少なくとも 3 組の重複がある。
        assert_eq!(lower_bound(Shape::new(12, 3, 3).unwrap()), 9);
        assert_eq!(result_lower_bound(Shape::new(60, 2, 2).unwrap()), (420, 420));
    }
}
