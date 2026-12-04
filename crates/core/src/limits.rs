//! 扱う会の大きさの上限。画面の入力の範囲も、共有リンクの検証も、ここだけを読む。
//!
//! 小規模な会に絞る: 端末のブラウザで1秒以内に探し終わる大きさと、共有リンクの長さ（人数 × 回数の文字数）で決めた。

/// 参加人数の下限。2卓に2人ずつ。
pub const PEOPLE_MIN: usize = 4;
/// 参加人数の上限。
pub const PEOPLE_MAX: usize = 60;
/// 卓数の下限。1卓だと分ける意味が無い。
pub const TABLES_MIN: usize = 2;
/// 卓数の上限。卓の名前は A から順に付けるので、アルファベットに収まる数にする。
pub const TABLES_MAX: usize = 20;
/// 1卓の最少人数。1人の卓では誰とも話せない。
pub const SEATS_PER_TABLE_MIN: usize = 2;
/// 回数の下限。1回だけなら「次の卓分け」が要らない。
pub const ROUNDS_MIN: usize = 2;
/// 回数の上限。
pub const ROUNDS_MAX: usize = 10;

/// その人数で作れる卓数の上限（1卓 [`SEATS_PER_TABLE_MIN`] 人以上）。
#[must_use]
pub fn tables_max_for(people: usize) -> usize {
    TABLES_MAX.min(people / SEATS_PER_TABLE_MIN)
}
