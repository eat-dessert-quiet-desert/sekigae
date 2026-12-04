use crate::{Error, Shape};

/// 全回の卓分け。各回で全員がちょうど1つの卓に入り、卓の人数差が最大1人であることを、作った時点で保証する。
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Plan {
    shape: Shape,
    /// `seats[round * people + person]` がその回のその人の卓番号（0 始まり）。
    seats: Vec<u8>,
}

impl Plan {
    /// 卓番号の並び（回ごとに参加者の番号順）から作る。
    ///
    /// # Errors
    ///
    /// 並びの長さが人数 × 回数と違う・卓番号が卓数を超える・ある回の卓の人数差が2人以上、のどれか。
    pub fn from_seats(shape: Shape, seats: Vec<u8>) -> Result<Self, Error> {
        let (people, tables) = (shape.people(), shape.tables());
        let expected = people * shape.rounds();
        if seats.len() != expected {
            return Err(Error::SeatsLength { expected, actual: seats.len() });
        }
        let mut sizes = shape.table_sizes();
        sizes.sort_unstable();
        for (round, row) in seats.chunks_exact(people).enumerate() {
            let mut counts = vec![0_usize; tables];
            for (person, &table) in row.iter().enumerate() {
                let slot = counts.get_mut(usize::from(table)).ok_or(Error::TableIndex { round, person })?;
                *slot += 1;
            }
            counts.sort_unstable();
            if counts != sizes {
                return Err(Error::Unbalanced { round });
            }
        }
        Ok(Self { shape, seats })
    }

    #[must_use]
    pub fn shape(&self) -> Shape {
        self.shape
    }

    /// 卓番号の並び（回ごとに参加者の番号順）。
    #[must_use]
    pub fn seats(&self) -> &[u8] {
        &self.seats
    }

    /// 各回の卓番号の並び。
    pub fn rounds(&self) -> impl Iterator<Item = &[u8]> {
        self.seats.chunks_exact(self.shape.people())
    }

    pub(crate) fn into_seats(self) -> Vec<u8> {
        self.seats
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn shape() -> Shape {
        Shape::new(4, 2, 2).unwrap()
    }

    #[test]
    fn 釣り合った卓分けは受け付ける() {
        let plan = Plan::from_seats(shape(), vec![0, 0, 1, 1, 0, 1, 0, 1]).unwrap();
        assert_eq!(plan.rounds().count(), 2);
    }

    #[test]
    fn 長さが違うと受け付けない() {
        assert_eq!(Plan::from_seats(shape(), vec![0, 0, 1, 1]), Err(Error::SeatsLength { expected: 8, actual: 4 }));
    }

    #[test]
    fn 卓数を超える番号は受け付けない() {
        assert_eq!(
            Plan::from_seats(shape(), vec![0, 0, 1, 1, 0, 2, 1, 1]),
            Err(Error::TableIndex { round: 1, person: 1 })
        );
    }

    #[test]
    fn 人数差が2人以上の回は受け付けない() {
        assert_eq!(Plan::from_seats(shape(), vec![0, 0, 1, 1, 0, 0, 0, 1]), Err(Error::Unbalanced { round: 1 }));
    }
}
