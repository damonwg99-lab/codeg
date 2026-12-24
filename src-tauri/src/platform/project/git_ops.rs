//! [ai-platform] Fork-only git operations used by the branch board / branch
//! compare flows. Kept in the platform module so upstream's `folders.rs` and
//! `web/handlers/git.rs` stay untouched.

use std::path::Path;
use std::process::Stdio;

use crate::app_error::AppCommandError;
use crate::commands::folders::GitPushResult;
use crate::models::GitCredentials;

/// Configure a remote git command exactly like upstream's core helpers:
/// never prompt interactively, use explicit credentials when given, else fall
/// back to the stored account credentials for the repo.
async fn prepare_remote_git_cmd(
    cmd: &mut tokio::process::Command,
    repo_path: &str,
    credentials: Option<&GitCredentials>,
    db: &crate::db::AppDatabase,
    data_dir: &Path,
) {
    cmd.env("GIT_TERMINAL_PROMPT", "0").stdin(Stdio::null());

    if let Some(creds) = credentials {
        if let Ok(askpass) = crate::git_credential::ensure_askpass_script(data_dir) {
            crate::git_credential::inject_credentials(
                cmd,
                &creds.username,
                &creds.password,
                &askpass,
            );
        }
    } else {
        crate::git_credential::try_inject_for_repo_remote(
            cmd,
            repo_path,
            None,
            &db.conn,
            data_dir,
        )
        .await;
    }
}

/// `git fetch --all` with optional `--prune` (branch board's fetch-all
/// refresh drops remote-tracking refs whose branch was deleted upstream).
pub async fn git_fetch_core(
    path: &str,
    credentials: Option<&GitCredentials>,
    db: &crate::db::AppDatabase,
    data_dir: &Path,
    prune: bool,
) -> Result<String, AppCommandError> {
    let mut cmd = crate::process::tokio_command("git");
    cmd.args(["fetch", "--all"]).current_dir(path);
    if prune {
        cmd.arg("--prune");
    }
    prepare_remote_git_cmd(&mut cmd, path, credentials, db, data_dir).await;

    let output = cmd.output().await.map_err(AppCommandError::io)?;
    if !output.status.success() {
        return Err(crate::commands::folders::classify_remote_git_error(
            "fetch --all",
            &output.stderr,
        ));
    }
    Ok(String::from_utf8_lossy(&output.stderr)
        .trim()
        .to_string())
}

/// Resolve a comparison base to a ref that exists locally: the local branch
/// when present, else a remote-tracking branch under any configured remote
/// (e.g. an env branch that only exists on `origin`/`company`). Falls back to
/// the bare name.
async fn resolve_compare_ref(path: &str, name: &str) -> String {
    let local_ref = format!("refs/heads/{name}");
    if crate::process::tokio_command("git")
        .args(["rev-parse", "--verify", "--quiet", &local_ref])
        .current_dir(path)
        .output()
        .await
        .map(|output| output.status.success())
        .unwrap_or(false)
    {
        return name.to_string();
    }
    if let Ok(output) = crate::process::tokio_command("git")
        .args(["for-each-ref", "--format=%(refname:short)", "refs/remotes"])
        .current_dir(path)
        .output()
        .await
    {
        if output.status.success() {
            let suffix = format!("/{name}");
            let mut matches: Vec<String> = String::from_utf8_lossy(&output.stdout)
                .lines()
                .map(|line| line.trim().to_string())
                .filter(|line| line.ends_with(&suffix) && !line.ends_with("/HEAD"))
                .collect();
            matches.sort();
            if let Some(first) = matches.into_iter().next() {
                return first;
            }
        }
    }
    name.to_string()
}

/// Tip-to-tip diff between a comparison base and a branch (`git diff
/// <base>...<branch>`). Without `base_branch`, preserves the historical
/// worktree-relative behaviour (`git diff <branch>`).
pub async fn git_diff_with_branch_core(
    path: &str,
    branch: &str,
    file: Option<&str>,
    base_branch: Option<&str>,
) -> Result<String, AppCommandError> {
    crate::git_repo::ensure_git_repo(path)?;

    let target_branch = branch.trim();
    if target_branch.is_empty() {
        return Err(AppCommandError::invalid_input(
            "Branch name cannot be empty",
        ));
    }

    let literal_file = file.map(crate::commands::folders::to_git_literal_pathspec);
    let mut args = vec!["diff".to_string(), "--no-color".to_string()];
    match base_branch.map(str::trim) {
        Some(base) if !base.is_empty() => {
            let compare_ref = resolve_compare_ref(path, base).await;
            args.push(format!("{compare_ref}...{target_branch}"));
        }
        _ => args.push(target_branch.to_string()),
    }
    if let Some(ref literal_file) = literal_file {
        args.push("--".to_string());
        args.push(literal_file.clone());
    }

    let output = crate::process::tokio_command("git")
        .args(["-c", "core.quotePath=false"])
        .args(&args)
        .current_dir(path)
        .output()
        .await
        .map_err(AppCommandError::io)?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(AppCommandError::external_command(
            "git diff failed",
            format!("branch={target_branch}; {stderr}"),
        ));
    }

    Ok(String::from_utf8_lossy(&output.stdout).to_string())
}

/// Re-arm the local remote-tracking ref after a push on a single-branch clone.
async fn ensure_tracking_ref(path: &str, remote: &str, branch: &str) {
    let tracking_ref = format!("refs/remotes/{remote}/{branch}");
    let _ = crate::process::tokio_command("git")
        .args(["update-ref", &tracking_ref, branch])
        .current_dir(path)
        .output()
        .await;
}

/// Resolve the pushed branch name from `branch` (explicit ref) or the
/// currently checked-out branch, matching how the push refspec was built.
async fn pushed_branch_name(path: &str, branch: Option<&str>) -> Option<String> {
    if let Some(explicit) = branch.map(str::trim).filter(|value| !value.is_empty()) {
        return Some(explicit.to_string());
    }
    let output = crate::process::tokio_command("git")
        .args(["rev-parse", "--abbrev-ref", "HEAD"])
        .current_dir(path)
        .output()
        .await
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let head = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if head.is_empty() || head == "HEAD" {
        return None;
    }
    Some(head)
}

/// Push through upstream's `git_push_core`, then re-arm the tracking ref on
/// single-branch clones so the next `get_unpushed_hashes` probe sees the push.
#[allow(clippy::too_many_arguments)]
pub async fn git_push_core(
    data_dir: &Path,
    emitter: &crate::web::event_bridge::EventEmitter,
    folder_id: Option<i32>,
    path: &str,
    remote: Option<&str>,
    branch: Option<&str>,
    credentials: Option<&GitCredentials>,
    db: &crate::db::AppDatabase,
) -> Result<GitPushResult, AppCommandError> {
    let result = crate::commands::folders::git_push_core(
        data_dir,
        emitter,
        folder_id,
        path,
        remote,
        branch,
        credentials,
        db,
    )
    .await?;

    let target_remote = remote.filter(|value| !value.is_empty()).unwrap_or("origin");
    if let Some(tracking_branch) = pushed_branch_name(path, branch).await {
        ensure_tracking_ref(path, target_remote, &tracking_branch).await;
    }
    Ok(result)
}

#[cfg(feature = "tauri-runtime")]
#[cfg_attr(feature = "tauri-runtime", tauri::command)]
pub async fn platform_git_fetch(
    path: String,
    credentials: Option<GitCredentials>,
    db: tauri::State<'_, crate::db::AppDatabase>,
    app_handle: tauri::AppHandle,
    prune: Option<bool>,
) -> Result<String, AppCommandError> {
    use tauri::Manager;
    let data_dir = app_handle.path().app_data_dir().map_err(|e| {
        AppCommandError::external_command("Failed to resolve app data dir", e.to_string())
    })?;
    let data_dir = crate::paths::resolve_effective_data_dir(&data_dir);
    git_fetch_core(
        &path,
        credentials.as_ref(),
        &db,
        &data_dir,
        prune.unwrap_or(false),
    )
    .await
}

#[cfg(feature = "tauri-runtime")]
#[cfg_attr(feature = "tauri-runtime", tauri::command)]
pub async fn platform_git_diff_with_branch(
    path: String,
    branch: String,
    file: Option<String>,
    base_branch: Option<String>,
) -> Result<String, AppCommandError> {
    git_diff_with_branch_core(&path, &branch, file.as_deref(), base_branch.as_deref()).await
}

#[cfg(feature = "tauri-runtime")]
#[cfg_attr(feature = "tauri-runtime", tauri::command)]
#[allow(clippy::too_many_arguments)]
pub async fn platform_git_push(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    path: String,
    remote: Option<String>,
    branch: Option<String>,
    credentials: Option<GitCredentials>,
    folder_id: Option<i32>,
    db: tauri::State<'_, crate::db::AppDatabase>,
) -> Result<GitPushResult, AppCommandError> {
    use tauri::Manager;
    let folder_id = folder_id.or_else(|| {
        window
            .label()
            .strip_prefix("push-")
            .and_then(|value| value.parse::<i32>().ok())
    });
    let data_dir = app.path().app_data_dir().map_err(|e| {
        AppCommandError::external_command("Failed to resolve app data dir", e.to_string())
    })?;
    let data_dir = crate::paths::resolve_effective_data_dir(&data_dir);
    let emitter = crate::web::event_bridge::EventEmitter::from_app(&app);
    git_push_core(
        &data_dir,
        &emitter,
        folder_id,
        &path,
        remote.as_deref(),
        branch.as_deref(),
        credentials.as_ref(),
        &db,
    )
    .await
}
