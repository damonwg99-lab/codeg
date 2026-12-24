//! Platform (Cluster A/B/C/D/E) HTTP route table, split into its own module so
//! `web/router.rs` can register all platform routes with one `.merge(...)` call
//! without threading every platform endpoint through the giant main route list.
//!
//! The returned [`Router`] carries no auth/CORS layer of its own — it gets the
//! same `require_token` middleware / CORS wrapping the rest of `api` gets once
//! `build_router` merges it in BEFORE applying `.layer(auth::require_token)`.
//! That keeps every platform route under the same `CODEG_TOKEN` gate as the
//! core router without duplicating the middleware setup. Multipart upload
//! routes (KB doc / task attachment / AI intermediate doc) carry their own
//! `DefaultBodyLimit::disable()` which composes with the outer auth layer
//! exactly as it would inline.

use axum::{
    extract::DefaultBodyLimit,
    routing::post,
    Json, Router,
};
use serde::Deserialize;

/// Web params for `/search_files_content` (Cluster E). The desktop path streams
/// results via the `search_files_content:results` event; the web/server path
/// returns the full `Vec<FileContentMatch>` synchronously via this endpoint.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SearchFilesContentParams {
    base_path: String,
    keyword: String,
    max_results: Option<usize>,
}

/// Inline handler for `/search_files_content` — delegates to the shared
/// `commands::file_search::search_files_content` core. Lives here instead of
/// in `handlers/folders.rs` to keep the Cluster E surface grouped with the
/// rest of the platform routes (D32 decoupling).
async fn search_files_content(
    Json(params): Json<SearchFilesContentParams>,
) -> Result<
    Json<Vec<crate::commands::file_search::FileContentMatch>>,
    crate::app_error::AppCommandError,
> {
    let result = crate::commands::file_search::search_files_content(
        params.base_path,
        params.keyword,
        params.max_results,
    )
    .await?;
    Ok(Json(result))
}

/// Build the platform route router. The routes match the command names used by
/// the web transport (`call("list_projects") -> POST /api/list_projects`), so
/// they share the same flat `/api/` namespace as the rest of the API — no
/// `/platform/` prefix is introduced.
pub fn platform_routes() -> Router {
    Router::new()
        // ─── Project + zentao + credentials (Cluster A) ─────────────────────
        .route("/list_projects", post(handlers::platform::project::list_projects))
        .route("/get_project", post(handlers::platform::project::get_project))
        .route("/create_project", post(handlers::platform::project::create_project))
        .route("/update_project", post(handlers::platform::project::update_project))
        .route("/delete_project", post(handlers::platform::project::delete_project))
        .route("/list_project_repos", post(handlers::platform::project::list_project_repos))
        .route("/add_project_repo", post(handlers::platform::project::add_project_repo))
        .route("/update_project_repo", post(handlers::platform::project::update_project_repo))
        .route("/remove_project_repo", post(handlers::platform::project::remove_project_repo))
        .route(
            "/git_project_branch_matrix",
            post(handlers::platform::branch_board::git_project_branch_matrix),
        )
        .route(
            "/git_worktree_add_existing",
            post(handlers::platform::branch_board::git_worktree_add_existing),
        )
        .route(
            "/git_worktree_remove_temp",
            post(handlers::platform::branch_board::git_worktree_remove_temp),
        )
        .route(
            "/list_branch_states",
            post(handlers::platform::branch_board::list_branch_states),
        )
        .route(
            "/upsert_branch_state",
            post(handlers::platform::branch_board::upsert_branch_state),
        )
        .route(
            "/git_pull_branch",
            post(handlers::platform::branch_board::git_pull_branch),
        )
        .route(
            "/git_delete_branch_remote",
            post(handlers::platform::branch_board::git_delete_branch_remote),
        )
        .route(
            "/git_branch_diff_files",
            post(handlers::platform::branch_board::git_branch_diff_files),
        )
        .route(
            "/git_branch_diff_file",
            post(handlers::platform::branch_board::git_branch_diff_file),
        )
        .route(
            "/git_branch_own_commits",
            post(handlers::platform::branch_board::git_branch_own_commits),
        )
        .route("/scan_git_repos", post(handlers::platform::project::scan_git_repos))
        .route("/get_global_config", post(handlers::platform::project::get_global_config))
        .route("/set_global_config", post(handlers::platform::project::set_global_config))
        .route("/save_credential", post(handlers::platform::project::save_credential))
        .route("/delete_credential", post(handlers::platform::project::delete_credential))
        .route(
            "/check_credential_exists",
            post(handlers::platform::project::check_credential_exists),
        )
        // ─── Tasks + task-type mapping + decomposition + branch links (Clusters A/B/D) ─
        .route("/list_tasks", post(handlers::platform::task::list_tasks))
        .route("/get_task", post(handlers::platform::task::get_task))
        .route("/create_task", post(handlers::platform::task::create_task))
        .route("/update_task", post(handlers::platform::task::update_task))
        .route("/update_task_status", post(handlers::platform::task::update_task_status))
        .route("/delete_task", post(handlers::platform::task::delete_task))
        .route("/link_conversation", post(handlers::platform::task::link_conversation))
        .route(
            "/create_conversation_for_task",
            post(handlers::platform::task::create_conversation_for_task),
        )
        .route("/unlink_conversation", post(handlers::platform::task::unlink_conversation))
        .route(
            "/list_task_conversations",
            post(handlers::platform::task::list_task_conversations),
        )
        .route(
            "/get_task_by_conversation",
            post(handlers::platform::task::get_task_by_conversation),
        )
        .route(
            "/list_task_type_mappings",
            post(handlers::platform::task::list_task_type_mappings),
        )
        .route(
            "/create_task_type_mapping",
            post(handlers::platform::task::create_task_type_mapping),
        )
        .route(
            "/update_task_type_mapping",
            post(handlers::platform::task::update_task_type_mapping),
        )
        .route(
            "/delete_task_type_mapping",
            post(handlers::platform::task::delete_task_type_mapping),
        )
        .route(
            "/create_decomposition",
            post(handlers::platform::task::create_decomposition),
        )
        // ─── Knowledge Base: scan / docs / skills / upload / watcher (Cluster C) ─
        .route(
            "/scan_knowledge_repo",
            post(handlers::platform::knowledge::scan_knowledge_repo),
        )
        .route(
            "/list_knowledge_docs",
            post(handlers::platform::knowledge::list_knowledge_docs),
        )
        .route(
            "/search_knowledge_docs",
            post(handlers::platform::knowledge::search_knowledge_docs),
        )
        .route(
            "/search_knowledge_docs_fts",
            post(handlers::platform::knowledge::search_knowledge_docs_fts),
        )
        .route("/get_knowledge_doc", post(handlers::platform::knowledge::get_knowledge_doc))
        .route(
            "/update_knowledge_doc",
            post(handlers::platform::knowledge::update_knowledge_doc),
        )
        .route(
            "/delete_knowledge_doc",
            post(handlers::platform::knowledge::delete_knowledge_doc),
        )
        .route("/list_skills", post(handlers::platform::knowledge::list_skills))
        .route(
            "/init_knowledge_repo",
            post(handlers::platform::knowledge::init_knowledge_repo),
        )
        .route(
            "/read_kb_doc_content",
            post(handlers::platform::knowledge::read_kb_doc_content),
        )
        .route("/start_kb_watch", post(handlers::platform::knowledge::start_kb_watch))
        .route("/stop_kb_watch", post(handlers::platform::knowledge::stop_kb_watch))
        // Multipart upload routes — disabled DefaultBodyLimit so large KB docs
        // / task attachments bypass the default 2 MiB request cap.
        .route(
            "/upload_kb_doc",
            post(handlers::platform::knowledge::upload_kb_doc).layer(DefaultBodyLimit::disable()),
        )
        .route(
            "/upload_task_attachment",
            post(handlers::platform::knowledge::upload_task_attachment)
                .layer(DefaultBodyLimit::disable()),
        )
        .route(
            "/upload_task_ai_intermediate_doc",
            post(handlers::platform::knowledge::upload_task_ai_intermediate_doc)
                .layer(DefaultBodyLimit::disable()),
        )
        // ─── File content search (Cluster E) ────────────────────────────────
        .route(
            "/search_files_content",
            post(search_files_content),
        )
        // ─── Platform git operations ────────────────────────────────────────
        .route(
            "/platform_git_fetch",
            post(handlers::platform::git::platform_git_fetch),
        )
        .route(
            "/platform_git_diff_with_branch",
            post(handlers::platform::git::platform_git_diff_with_branch),
        )
        .route(
            "/platform_git_push",
            post(handlers::platform::git::platform_git_push),
        )
}

use crate::web::handlers;