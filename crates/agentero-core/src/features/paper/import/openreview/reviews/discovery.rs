//! Public submission search is deliberately independent of the reader's
//! account. An index hit is a possible forum, never evidence of a review.
use super::{field, public, unavailable, valid_note_id, venue_label, AppError, StatusCode, Value};
use crate::features::paper::{
    catalog::papers::PaperRecord,
    import::sources::openreview::{forum_url, is_stub, url_only_record, venue_year},
};
use serde::Serialize;
use std::collections::HashSet;
use url::Url;

const PAGE_SIZE: usize = 40;

#[derive(Debug, serde::Deserialize, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct OpenReviewCandidate {
    pub url: String,
    pub title: String,
    pub authors: Vec<String>,
    pub venue: Option<String>,
}

#[derive(Debug, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct OpenReviewSearchPage {
    pub candidates: Vec<OpenReviewCandidate>,
    pub next_offset: Option<u32>,
}

fn public_authors(note: &Value) -> Vec<String> {
    let authors = &note["content"]["authors"];
    authors
        .get("value")
        .unwrap_or(authors)
        .as_array()
        .filter(|_| public(authors, true))
        .into_iter()
        .flatten()
        // Some venues publish author objects. Only consume public display
        // names, never account IDs, profiles or other identifying fields.
        .filter_map(|author| {
            let name = author.get("fullname").unwrap_or(author);
            if !public(author, true) || !public(name, true) {
                return None;
            }
            name.get("value").unwrap_or(name).as_str()
        })
        .map(str::trim)
        .filter(|name| !name.is_empty() && !name.eq_ignore_ascii_case("anonymous"))
        .map(str::to_owned)
        .collect()
}

fn candidate(note: &Value) -> Option<OpenReviewCandidate> {
    let id = note["id"].as_str()?;
    if !public(note, false) || note["forum"] != id || !valid_note_id(id, "") {
        return None;
    }
    // Search also indexes DBLP, Crossref and ORCID records for the very
    // same paper. Only a submission can own a conference discussion.
    let invitations = note["invitations"]
        .as_array()
        .into_iter()
        .flatten()
        .chain(note.get("invitation"));
    if !invitations.filter_map(Value::as_str).any(|invitation| {
        let name = invitation.rsplit('/').next().unwrap_or_default();
        name.eq_ignore_ascii_case("submission") || name.ends_with("_Submission")
    }) {
        return None;
    }

    Some(OpenReviewCandidate {
        url: format!("https://openreview.net/forum?id={id}"),
        title: field(note, &["title"])?,
        authors: public_authors(note),
        venue: venue_label(note),
    })
}

// Feed candidates must carry a real public forum. Fetch replies with the
// page, not once per paper, and filter every reply with the reader's ACLs.
fn reviewed_submission(note: &Value) -> Option<(OpenReviewCandidate, String)> {
    let paper = candidate(note)?;
    let id = note["id"].as_str()?;
    let abstract_text = field(note, &["abstract"])?;
    let reviewed = note["details"]["directReplies"]
        .as_array()?
        .iter()
        .filter_map(|reply| super::review_note(reply, id))
        .any(|reply| matches!(reply.kind, super::OpenReviewKind::Review));
    reviewed.then_some((paper, abstract_text))
}

pub(crate) async fn reviewed_papers(
    venues: &[String],
    day: u32,
) -> Result<Vec<(OpenReviewCandidate, String)>, AppError> {
    const PAGE: usize = 20;
    let mut papers = Vec::new();
    let mut seen = HashSet::new();
    let mut error = None;
    let client = super::super::api_client().map_err(|_| unavailable())?;
    let endpoint = format!("{}/notes", super::API_ORIGIN);
    for venue in venues {
        // TMLR publishes continuously. For annual meetings rotate a window
        // of accepted submissions so the daily pool changes between releases.
        let offset = if venue == "TMLR" {
            0
        } else {
            day as usize % 30 * PAGE
        };
        let request = client
            .get(&endpoint)
            .query(&[
                ("content.venueid", venue.as_str()),
                ("sort", "pdate:desc"),
                ("details", "directReplies"),
                ("limit", &PAGE.to_string()),
                ("offset", &offset.to_string()),
            ])
            .header(reqwest::header::ACCEPT, "application/json");
        let data = match super::read_notes(request, &endpoint, false).await {
            Ok(value) => value,
            Err(err) => {
                let blocked = matches!(
                    err.code(),
                    "openreview_rate_limited"
                        | "openreview_verification_required"
                        | "openreview_access_required"
                );
                error = Some(err);
                if blocked {
                    break;
                }
                continue;
            }
        };
        let Some(notes) = data["notes"].as_array() else {
            error = Some(unavailable());
            continue;
        };
        papers.extend(
            notes
                .iter()
                .take(PAGE)
                .filter_map(reviewed_submission)
                .filter(|(paper, _)| seen.insert(paper.url.clone())),
        );
    }
    if papers.is_empty() {
        if let Some(err) = error {
            return Err(err);
        }
    }
    Ok(papers)
}

fn parse_page(data: &Value, offset: u32) -> Result<OpenReviewSearchPage, AppError> {
    let notes = data["notes"].as_array().ok_or_else(unavailable)?;
    let mut seen = HashSet::new();
    let candidates = notes
        .iter()
        .take(PAGE_SIZE)
        .filter_map(candidate)
        .filter(|paper| seen.insert(paper.url.clone()))
        .collect();
    // Offset counts raw search hits, including the records filtered out above.
    let next = offset.saturating_add(PAGE_SIZE as u32);
    let next_offset = (notes.len() >= PAGE_SIZE
        && data["count"]
            .as_u64()
            .is_none_or(|total| total > u64::from(next)))
    .then_some(next);
    Ok(OpenReviewSearchPage {
        candidates,
        next_offset,
    })
}

pub async fn search(
    term: &str,
    by_author: bool,
    group: &str,
    offset: u32,
) -> Result<OpenReviewSearchPage, AppError> {
    let term = term.trim();
    let group = group.trim();
    if term.is_empty() || term.chars().count() > 512 || group.chars().count() > 128 {
        return Err(unavailable());
    }
    let response = super::super::api_client()
        .map_err(|_| unavailable())?
        .get(format!("{}/notes/search", super::API_ORIGIN))
        .query(&[
            ("term", term),
            ("content", if by_author { "authors" } else { "all" }),
            ("group", if group.is_empty() { "all" } else { group }),
            ("source", "forum"),
            ("limit", &PAGE_SIZE.to_string()),
            ("offset", &offset.to_string()),
        ])
        .header(reqwest::header::ACCEPT, "application/json")
        .send()
        .await
        .map_err(|_| unavailable())?;
    if response.status() == StatusCode::TOO_MANY_REQUESTS {
        return Err(super::rate_limited());
    }
    let response = super::check_access(response, false)?;
    if !response.status().is_success() {
        return Err(unavailable());
    }
    parse_page(&response.json().await.map_err(|_| unavailable())?, offset)
}

// Recheck the submission at import time. A signed-in response can contain
// hidden metadata even when its discussion is public. Do not fall through
// to account-only metadata, HTML or a PDF to recover a restricted field.
pub(crate) async fn public_import(text: &str) -> Result<PaperRecord, AppError> {
    let (id, forum) = forum_url(text).ok_or_else(super::not_public)?;
    let data = super::request_notes(&id, false, false).await?;
    public_record(&data, &id, forum)
}

fn public_record(data: &Value, id: &str, forum: Url) -> Result<PaperRecord, AppError> {
    let note = super::public_submission(data, id)?;
    let mut record = url_only_record(id, forum);
    record.title = field(note, &["title"]).ok_or_else(super::not_public)?;
    if is_stub(&record, id) {
        return Err(super::not_public());
    }
    record.authors = public_authors(note);
    record.abstract_text = field(note, &["abstract"]);
    record.publication = field(note, &["venue"]);
    record.year = field(note, &["venueid"])
        .as_deref()
        .and_then(venue_year)
        .and_then(|year| year.parse().ok());
    record.doi = field(note, &["doi"]);
    if field(note, &["pdf"]).is_none() {
        record.pdf_url = None;
    }
    record.meta_source = Some("openreview_api".into());
    Ok(record)
}
