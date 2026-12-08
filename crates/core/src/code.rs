//! 共有リンクのフラグメントに載せる文字列。
//!
//! 形は `1.<人数>.<卓数>.<回数>.<卓番号の並び>`。並びは回ごとに参加者の番号順で、卓番号を 36 進の1文字（0-9a-z）で書く。
//! 確定した卓分けそのものを持つので、別の端末で開いても探し直さずに同じ表になる。
//! 開くときは形・版・大きさ・卓の人数の釣り合いを確かめ、1つでも外れたら開かない。

use crate::limits::{PEOPLE_MAX, ROUNDS_MAX};
use crate::{Error, Plan, Shape};

/// いまの版。形を変えるときは上げ、古い版を開けるかを決める。
pub const VERSION: &str = "1";
const RADIX: u32 = 36;
/// 人数・卓数・回数の桁数の上限（どれも2桁に収まる）。
const NUMBER_DIGITS_MAX: usize = 2;
/// v1 の最大バイト数。版・4個の区切り・3個の数値・全席の卓番号。
pub const MAX_CODE_BYTES: usize = VERSION.len() + 4 + 3 * NUMBER_DIGITS_MAX + PEOPLE_MAX * ROUNDS_MAX;

/// 卓分けを文字列にする。
///
/// # Panics
///
/// 起きない（卓番号は [`crate::limits::TABLES_MAX`] より小さく、36 進の1文字に収まる）。
#[must_use]
pub fn encode(plan: &Plan) -> String {
    let shape = plan.shape();
    let seats: String = plan
        .seats()
        .iter()
        .map(|&t| char::from_digit(u32::from(t), RADIX).expect("卓番号は卓数の上限より小さい"))
        .collect();
    format!("{VERSION}.{}.{}.{}.{seats}", shape.people(), shape.tables(), shape.rounds())
}

/// 文字列から卓分けを開く。
///
/// # Errors
///
/// 形が違う・版が違う・大きさが範囲の外・卓番号の並びが卓分けとして成り立たない、のどれか。
pub fn decode(code: &str) -> Result<Plan, Error> {
    if code.len() > MAX_CODE_BYTES {
        return Err(Error::Malformed);
    }
    let mut fields = code.split('.');
    let [Some(version), Some(people), Some(tables), Some(rounds), Some(seats), None] =
        std::array::from_fn(|_| fields.next())
    else {
        return Err(Error::Malformed);
    };
    if version != VERSION {
        return Err(Error::Version);
    }
    let shape = Shape::new(number(people)?, number(tables)?, number(rounds)?)?;
    let expected = shape.people() * shape.rounds();
    if seats.len() != expected {
        return Err(Error::SeatsLength { expected, actual: seats.len() });
    }
    let seats = seats
        .chars()
        .map(|c| {
            if c.is_ascii_uppercase() {
                return Err(Error::Malformed);
            }
            c.to_digit(RADIX).map(|d| d as u8).ok_or(Error::Malformed)
        })
        .collect::<Result<Vec<u8>, Error>>()?;
    Plan::from_seats(shape, seats)
}

fn number(text: &str) -> Result<usize, Error> {
    if text.is_empty() || text.len() > NUMBER_DIGITS_MAX || !text.bytes().all(|b| b.is_ascii_digit()) {
        return Err(Error::Malformed);
    }
    text.parse().map_err(|_| Error::Malformed)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn plan() -> Plan {
        Plan::from_seats(Shape::new(4, 2, 3).unwrap(), vec![0, 0, 1, 1, 0, 1, 0, 1, 0, 1, 1, 0]).unwrap()
    }

    #[test]
    fn 文字列にして開き直すと同じ卓分け() {
        let code = encode(&plan());
        assert_eq!(code, "1.4.2.3.001101010110");
        assert_eq!(decode(&code), Ok(plan()));
    }

    #[test]
    fn 最長の卓分けは開き_バイト数を超えたら座席を読む前に断る() {
        use crate::limits::TABLES_MAX;
        let shape = Shape::new(PEOPLE_MAX, TABLES_MAX, ROUNDS_MAX).unwrap();
        let plan = crate::lottery(shape, 0);
        let code = encode(&plan);
        assert_eq!(code.len(), MAX_CODE_BYTES);
        assert_eq!(decode(&code), Ok(plan));
        assert_eq!(decode(&format!("{code}0")), Err(Error::Malformed));
        // 長さは座席の変換より先に検証する。
        assert_eq!(decode("1.4.2.2.?"), Err(Error::SeatsLength { expected: 8, actual: 1 }));
    }

    #[test]
    fn 形が違うものは開かない() {
        for code in ["", "1.4.2.3", "1.4.2.3.0011.0", "1.4.2.x.001101010110", "1.+4.2.3.001101010110"] {
            assert_eq!(decode(code), Err(Error::Malformed), "{code}");
        }
        assert_eq!(decode("1.4.2.3.0011010101A0"), Err(Error::Malformed));
        assert_eq!(decode("1.004.2.3.001101010110"), Err(Error::Malformed));
    }

    #[test]
    fn 版が違うものは開かない() {
        assert_eq!(decode("2.4.2.3.001101010110"), Err(Error::Version));
    }

    #[test]
    fn 範囲の外と成り立たない並びは開かない() {
        assert_eq!(decode("1.3.2.3.000"), Err(Error::People(3)));
        assert_eq!(decode("1.4.2.3.0011"), Err(Error::SeatsLength { expected: 12, actual: 4 }));
        assert_eq!(decode("1.4.2.3.001101010112"), Err(Error::TableIndex { round: 2, person: 3 }));
        assert_eq!(decode("1.4.2.3.001100010110"), Err(Error::Unbalanced { round: 1 }));
    }
}
