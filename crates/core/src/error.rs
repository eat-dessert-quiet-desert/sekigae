use std::fmt;

use crate::limits::{PEOPLE_MAX, PEOPLE_MIN, ROUNDS_MAX, ROUNDS_MIN, TABLES_MIN};

/// 入力や共有リンクを受け付けられない理由。
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Error {
    /// 参加人数が範囲の外。
    People(usize),
    /// 卓数が範囲の外（上限は人数で変わる）。
    Tables { tables: usize, max: usize },
    /// 回数が範囲の外。
    Rounds(usize),
    /// 共有リンクの形が違う（区切り・数字・文字）。
    Malformed,
    /// 共有リンクの版が、いまの画面で開けないもの。
    Version,
    /// 卓番号の並びの長さが、人数 × 回数と合わない。
    SeatsLength { expected: usize, actual: usize },
    /// 卓番号が卓数を超えている。
    TableIndex { round: usize, person: usize },
    /// ある回の卓の人数差が2人以上ある。
    Unbalanced { round: usize },
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::People(n) => write!(f, "参加人数は {PEOPLE_MIN}〜{PEOPLE_MAX} 人（{n} 人）"),
            Self::Tables { tables, max } => write!(f, "卓数は {TABLES_MIN}〜{max} 卓（{tables} 卓）"),
            Self::Rounds(n) => write!(f, "回数は {ROUNDS_MIN}〜{ROUNDS_MAX} 回（{n} 回）"),
            Self::Malformed => write!(f, "共有リンクの形が違う"),
            Self::Version => write!(f, "共有リンクの版が違う"),
            Self::SeatsLength { expected, actual } => {
                write!(f, "卓番号の数が {expected} ではなく {actual}")
            }
            Self::TableIndex { round, person } => {
                write!(f, "{} 回目の {} 番の卓番号が卓数を超えている", round + 1, person + 1)
            }
            Self::Unbalanced { round } => write!(f, "{} 回目の卓の人数差が2人以上ある", round + 1),
        }
    }
}

impl std::error::Error for Error {}
