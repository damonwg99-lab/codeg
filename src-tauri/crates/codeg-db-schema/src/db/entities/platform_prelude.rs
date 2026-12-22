//! [ai-platform] Re-exports for the fork's platform entities. Keeping them in
//! one fork-owned module means the upstream `entities/prelude.rs` only carries
//! a single `pub use super::platform_prelude::*;` line.

pub use super::platform_activity_log::Entity as PlatformActivityLog;
pub use super::platform_branch_matrix_cache::Entity as PlatformBranchMatrixCache;
pub use super::platform_branch_state::Entity as PlatformBranchState;
pub use super::platform_credential::Entity as PlatformCredential;
pub use super::platform_global_config::Entity as PlatformGlobalConfig;
pub use super::platform_knowledge_doc::Entity as PlatformKnowledgeDoc;
pub use super::platform_project::Entity as PlatformProject;
pub use super::platform_project_repo::Entity as PlatformProjectRepo;
pub use super::platform_task::Entity as PlatformTask;
pub use super::platform_task_conversation::Entity as PlatformTaskConversation;
pub use super::platform_task_decomposition::Entity as PlatformTaskDecomposition;
pub use super::platform_task_type_mapping::Entity as PlatformTaskTypeMapping;
