//! [ai-platform] Fork-only Axum handlers (project / branch board / task /
//! knowledge base). Kept under one module so the upstream
//! `web/handlers/mod.rs` only carries a single `pub mod platform;` line.

pub mod branch_board;
pub mod git;
pub mod knowledge;
pub mod project;
pub mod task;
