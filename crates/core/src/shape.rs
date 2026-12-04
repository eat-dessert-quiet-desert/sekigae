use crate::Error;
use crate::limits::{PEOPLE_MAX, PEOPLE_MIN, ROUNDS_MAX, ROUNDS_MIN, TABLES_MIN, tables_max_for};

/// 会の大きさ（参加人数・卓数・回数）。作れた時点で範囲の内側にある。
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct Shape {
    people: usize,
    tables: usize,
    rounds: usize,
}

impl Shape {
    /// 範囲を確かめて作る。
    ///
    /// # Errors
    ///
    /// 人数・卓数・回数のどれかが [`crate::limits`] の範囲の外なら、最初に外れたものを返す。
    pub fn new(people: usize, tables: usize, rounds: usize) -> Result<Self, Error> {
        if !(PEOPLE_MIN..=PEOPLE_MAX).contains(&people) {
            return Err(Error::People(people));
        }
        let max = tables_max_for(people);
        if !(TABLES_MIN..=max).contains(&tables) {
            return Err(Error::Tables { tables, max });
        }
        if !(ROUNDS_MIN..=ROUNDS_MAX).contains(&rounds) {
            return Err(Error::Rounds(rounds));
        }
        Ok(Self { people, tables, rounds })
    }

    #[must_use]
    pub fn people(self) -> usize {
        self.people
    }

    #[must_use]
    pub fn tables(self) -> usize {
        self.tables
    }

    #[must_use]
    pub fn rounds(self) -> usize {
        self.rounds
    }

    /// 各卓の人数。人数差は最大1人で、多い卓を先（A 卓の側）に並べる。
    #[must_use]
    pub fn table_sizes(self) -> Vec<usize> {
        let base = self.people / self.tables;
        let extra = self.people % self.tables;
        (0..self.tables).map(|t| base + usize::from(t < extra)).collect()
    }

    /// 1回で同卓になるペアの数。
    #[must_use]
    pub fn pairs_per_round(self) -> usize {
        self.table_sizes().iter().map(|&s| s * (s - 1) / 2).sum()
    }

    /// 参加者どうしのペアの総数。
    #[must_use]
    pub fn all_pairs(self) -> usize {
        self.people * (self.people - 1) / 2
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn 範囲の内側なら作れる() {
        let shape = Shape::new(12, 3, 3).unwrap();
        assert_eq!((shape.people(), shape.tables(), shape.rounds()), (12, 3, 3));
    }

    #[test]
    fn 範囲の外は最初に外れたものを返す() {
        assert_eq!(Shape::new(3, 2, 2), Err(Error::People(3)));
        assert_eq!(Shape::new(61, 2, 2), Err(Error::People(61)));
        assert_eq!(Shape::new(12, 1, 2), Err(Error::Tables { tables: 1, max: 6 }));
        assert_eq!(Shape::new(12, 7, 2), Err(Error::Tables { tables: 7, max: 6 }));
        assert_eq!(Shape::new(60, 21, 2), Err(Error::Tables { tables: 21, max: 20 }));
        assert_eq!(Shape::new(12, 3, 1), Err(Error::Rounds(1)));
        assert_eq!(Shape::new(12, 3, 11), Err(Error::Rounds(11)));
    }

    #[test]
    fn 卓の人数は差が最大1人で多い卓が先() {
        assert_eq!(Shape::new(14, 4, 2).unwrap().table_sizes(), vec![4, 4, 3, 3]);
        assert_eq!(Shape::new(12, 3, 2).unwrap().table_sizes(), vec![4, 4, 4]);
    }

    #[test]
    fn ペアの数() {
        let shape = Shape::new(12, 3, 3).unwrap();
        assert_eq!(shape.pairs_per_round(), 18);
        assert_eq!(shape.all_pairs(), 66);
    }
}
