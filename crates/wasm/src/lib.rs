//! sekigae-core をブラウザから呼ぶ口。判断は持たず、引数を [`Shape`] に通して core を呼び、結果を表示用に渡すだけ。
//!
//! 画面は人数・卓数・回数の範囲もここから読む（[`limits`]）。範囲を TypeScript に書き写さない。

use sekigae_core::limits::{PEOPLE_MAX, PEOPLE_MIN, ROUNDS_MAX, ROUNDS_MIN, TABLES_MIN, tables_max_for};
use sekigae_core::{Plan, Score, Shape, code, lottery, optimize, score};
use wasm_bindgen::prelude::*;

/// 画面に出す卓分けと、その評価。
#[wasm_bindgen]
pub struct Sheet {
    plan: Plan,
    score: Score,
}

impl Sheet {
    fn new(plan: Plan) -> Self {
        let score = score(&plan);
        Self { plan, score }
    }
}

#[wasm_bindgen]
impl Sheet {
    #[wasm_bindgen(getter)]
    #[must_use]
    pub fn people(&self) -> u32 {
        self.plan.shape().people() as u32
    }

    #[wasm_bindgen(getter)]
    #[must_use]
    pub fn tables(&self) -> u32 {
        self.plan.shape().tables() as u32
    }

    #[wasm_bindgen(getter)]
    #[must_use]
    pub fn rounds(&self) -> u32 {
        self.plan.shape().rounds() as u32
    }

    /// 卓番号の並び（回ごとに参加者の番号順・0 始まり）。
    #[wasm_bindgen(getter)]
    #[must_use]
    pub fn seats(&self) -> Vec<u8> {
        self.plan.seats().to_vec()
    }

    /// 2回以上同卓したペアの数。
    #[wasm_bindgen(getter, js_name = repeatedPairs)]
    #[must_use]
    pub fn repeated_pairs(&self) -> u32 {
        self.score.repeated_pairs
    }

    /// いちばん多く同卓したペアの回数。
    #[wasm_bindgen(getter, js_name = maxTogether)]
    #[must_use]
    pub fn max_together(&self) -> u32 {
        self.score.max_together
    }

    /// 共有リンクのフラグメントに載せる文字列。
    #[wasm_bindgen(getter)]
    #[must_use]
    pub fn code(&self) -> String {
        code::encode(&self.plan)
    }
}

fn exact_u32(value: f64) -> Result<u32, JsError> {
    if value.fract() != 0.0 || !(0.0..=f64::from(u32::MAX)).contains(&value) {
        return Err(JsError::new("0以上の整数を指定してください"));
    }
    // 符号・小数部・上限は変換前に確かめた。
    #[allow(clippy::cast_sign_loss)]
    Ok(value as u32)
}

fn shape(people: f64, tables: f64, rounds: f64) -> Result<Shape, JsError> {
    Shape::new(exact_u32(people)? as usize, exact_u32(tables)? as usize, exact_u32(rounds)? as usize)
        .map_err(|e| JsError::new(&e.to_string()))
}

/// 単純なくじ引き（比べる相手）。
///
/// # Errors
///
/// 人数・卓数・回数が範囲の外。
#[wasm_bindgen(js_name = drawLottery)]
pub fn draw_lottery(people: f64, tables: f64, rounds: f64, seed: u32) -> Result<Sheet, JsError> {
    Ok(Sheet::new(lottery(shape(people, tables, rounds)?, u64::from(seed))))
}

/// 同じ人との同卓が少ない卓分けを探す。同じ `seed` のくじ引きより悪くならない。
///
/// # Errors
///
/// 人数・卓数・回数が範囲の外。
#[wasm_bindgen(js_name = findPlan)]
pub fn find_plan(people: f64, tables: f64, rounds: f64, seed: u32) -> Result<Sheet, JsError> {
    Ok(Sheet::new(optimize(shape(people, tables, rounds)?, u64::from(seed))))
}

/// 共有リンクの文字列から卓分けを開く。
///
/// # Errors
///
/// 形・版・大きさ・卓の人数の釣り合いのどれかが合わない。
#[wasm_bindgen(js_name = openCode)]
pub fn open_code(text: &str) -> Result<Sheet, JsError> {
    code::decode(text).map(Sheet::new).map_err(|e| JsError::new(&e.to_string()))
}

/// 各卓の人数（多い卓が先）。
///
/// # Errors
///
/// 人数・卓数が範囲の外。
#[wasm_bindgen(js_name = tableSizes)]
pub fn table_sizes(people: f64, tables: f64) -> Result<Vec<u8>, JsError> {
    let shape = shape(people, tables, ROUNDS_MIN as f64)?;
    Ok(shape.table_sizes().into_iter().map(|s| s as u8).collect())
}

/// 入力の範囲。卓数の上限は人数で変わる。
#[wasm_bindgen]
pub struct Limits;

#[wasm_bindgen]
impl Limits {
    /// 共有文字列を UTF-8 で転送する際の上限。
    #[wasm_bindgen(js_name = maxCodeBytes)]
    #[must_use]
    pub fn max_code_bytes() -> u32 {
        code::MAX_CODE_BYTES as u32
    }

    #[wasm_bindgen(js_name = peopleMin)]
    #[must_use]
    pub fn people_min() -> u32 {
        PEOPLE_MIN as u32
    }

    #[wasm_bindgen(js_name = peopleMax)]
    #[must_use]
    pub fn people_max() -> u32 {
        PEOPLE_MAX as u32
    }

    #[wasm_bindgen(js_name = tablesMin)]
    #[must_use]
    pub fn tables_min() -> u32 {
        TABLES_MIN as u32
    }

    /// # Errors
    ///
    /// 人数が u32 で正確に表せる整数でない。
    #[wasm_bindgen(js_name = tablesMax)]
    pub fn tables_max(people: f64) -> Result<u32, JsError> {
        Ok(tables_max_for(exact_u32(people)? as usize) as u32)
    }

    #[wasm_bindgen(js_name = roundsMin)]
    #[must_use]
    pub fn rounds_min() -> u32 {
        ROUNDS_MIN as u32
    }

    #[wasm_bindgen(js_name = roundsMax)]
    #[must_use]
    pub fn rounds_max() -> u32 {
        ROUNDS_MAX as u32
    }
}
