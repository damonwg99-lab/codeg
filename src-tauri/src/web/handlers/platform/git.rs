//! [ai-platform] Fork-only git HTTP handlers (branch board fetch/prune, branch
//! compare with base, push tracking-ref repair). Kept in the platform handler
//! tree so upstream's `web/handlers/git.rs` stays untouched.

use std::sync::Arc;

use axum::{extract::Extension, Json};
use serde::Deserialize;

use crate::app_error::AppCommandError;
use crate::app_state::AppState;
use crate::commands::folders::GitPushResult;
use crate::models::GitCredentials;
use crate::platform::project::git_ops;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlatformGitFetchParams {
    pub path: String,
    pub credentials: Option<GitCredentials>,
    pub prune: Option<bool>,
}

pub async fn platform_git_fetch(
    Extension(state): Extension<Arc<AppState>>,
    Json(params): Json<PlatformGitFetchParams>,
) -> Result<Json<String>, AppCommandError> {
    let result = git_ops::git_fetch_core(
        &params.path,
        params.credentials.as_ref(),
        &state.db,
        &state.data_dir,
        params.prune.unwrap_or(false),
    )
    .await?;
    Ok(Json(result))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlatformGitDiffWithBranchParams {
    pub path: String,
    pub branch: String,
    pub file: Option<String>,
    pub base_branch: Option<String>,
}

pub async fn platform_git_diff_with_branch(
    Json(params): Json<PlatformGitDiffWithBranchParams>,
) -> Result<Json<String>, AppCommandError> {
    let result = git_ops::git_diff_with_branch_core(
        &params.path,
        &params.branch,
        params.file.as_deref(),
        params.base_branch.as_deref(),
    )
    .await?;
    Ok(Json(result))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlatformGitPushParams {
    pub folder_id: Option<i32>,
    pub path: String,
    pub remote: Option<String>,
    pub branch: Option<String>,
    pub credentials: Option<GitCredentials>,
}

pub async fn platform_git_push(
    Extension(state): Extension<Arc<AppState>>,
    Json(params): Json<PlatformGitPushParams>,
) -> Result<Json<GitPushResult>, AppCommandError> {
    let result = git_ops::git_push_core(
        &state.data_dir,
        &state.emitter,
        params.folder_id,
        &params.path,
        params.remote.as_deref(),
        params.branch.as_deref(),
        params.credentials.as_ref(),
        &state.db,
    )
    .await?;
    Ok(Json(result))
}
