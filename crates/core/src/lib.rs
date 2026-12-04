//! 交流会の卓分けを作る。
//!
//! 幹事が入れるのは参加人数・卓数・回数だけ。各回で全員がちょうど1つの卓に入り、卓の人数差が最大1人になる
//! 卓分けのうち、同じ人と何度も同卓するペアができるだけ少ないものを探す。
//!
//! - 制約（人数・卓数・回数の範囲と、卓の人数の釣り合い）は [`Shape`] と [`Plan`] が守る。
//! - 評価は [`score`]。同じ入力のくじ引き（[`lottery`]）と並べて、改善幅を測れる。
//! - 探索は [`optimize`]。最適解は保証しないが、同じ種のくじ引きより悪くならない。
//! - 共有リンクに載せる文字列は [`code`]。
//!
//! 画面（TypeScript）は判断を持たず、ここの結果を表示するだけにする（同じ判断を2か所に書かない）。

pub mod code;
mod error;
pub mod limits;
mod lottery;
mod optimize;
mod plan;
mod score;
mod shape;

pub use error::Error;
pub use lottery::lottery;
pub use optimize::{iterations_for, optimize, optimize_with};
pub use plan::Plan;
pub use score::{Score, lower_bound, score};
pub use shape::Shape;
