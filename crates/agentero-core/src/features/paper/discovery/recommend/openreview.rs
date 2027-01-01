//! The public OpenReview feed has its own daily picks but shares the arXiv ranker.
use super::{
    embed_text, run_key, store_items, stored_run, with_catalog, Ranking, RunParams, DEFAULT_TOP_N,
    ERR_NO_EMBEDDING,
};
use crate::error::AppError;
use crate::features::paper::import::openreview::reviews::discovery::{
    reviewed_papers, OpenReviewCandidate,
};
use crate::features::paper::source;
use chrono::{Datelike, NaiveDate, Utc};
use std::path::Path;

const SOURCE: &str = "openreview";

// Use the most recent completed edition, not next year's review cycle.
fn venues(date: NaiveDate) -> Vec<String> {
    let mut ids = vec!["TMLR".to_owned()];
    for (name, month) in [("ICLR", 5), ("ICML", 8), ("NeurIPS", 12)] {
        let year = date.year() - i32::from(date.month() < month);
        ids.push(format!("{name}.cc/{year}/Conference"));
    }
    ids
}

pub async fn recommend_openreview(
    vault: &Path,
    embedding: Option<(String, Option<String>, String)>,
) -> Result<Vec<OpenReviewCandidate>, AppError> {
    let model = embedding
        .as_ref()
        .ok_or_else(|| AppError::message(ERR_NO_EMBEDDING))?
        .2
        .clone();
    // Reopening the page or using two windows must not duplicate an API
    // request or an embedding batch. Read the cache after taking the lock.
    let _guard = source::lock(&vault.join(".agentero/openreview-recommendations"), None).await?;
    let today = Utc::now().date_naive();
    let params = RunParams {
        categories: venues(today),
        top_n: DEFAULT_TOP_N,
        model,
    };
    let key = run_key(SOURCE, &params);
    if let Some((at, _, json)) = with_catalog(vault, |conn| stored_run(conn, &key))? {
        if at.starts_with(&today.to_string()) {
            if let Ok(items) = serde_json::from_str::<Vec<OpenReviewCandidate>>(&json) {
                if !items.is_empty() {
                    return Ok(items);
                }
            }
        }
    }

    let ranking = Ranking::new(vault, embedding)?;
    let candidates = reviewed_papers(&params.categories, today.num_days_from_ce() as u32).await?;
    let items = ranking
        .rank(vault, candidates, params.top_n, |(paper, text)| {
            embed_text(&paper.title, text)
        })
        .await?
        .into_iter()
        .map(|((paper, _), _)| paper)
        .collect::<Vec<_>>();
    let at = crate::time::now_rfc3339_millis();
    with_catalog(vault, |conn| {
        store_items(conn, SOURCE, &key, &params, &at, &items)
    })?;
    Ok(items)
}
