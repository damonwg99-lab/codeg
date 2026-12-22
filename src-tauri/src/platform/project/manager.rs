use std::sync::{Arc, OnceLock};

/// Phase 1a simple PlatformManager — an empty shell.
/// Phase 1b will add active_project_id and related UI state management.
pub struct PlatformManager {
    inner: Arc<Inner>,
}

struct Inner {
    // Phase 1a: empty — Phase 1b will add fields like active_project_id
}

impl PlatformManager {
    pub fn new() -> Self {
        Self {
            inner: Arc::new(Inner {}),
        }
    }

    pub fn clone_ref(&self) -> Self {
        Self {
            inner: self.inner.clone(),
        }
    }
}

impl Default for PlatformManager {
    fn default() -> Self {
        Self::new()
    }
}

/// Process-wide platform manager handle (the fork's project/task state).
///
/// Deliberately not an `AppState` field: upstream reshapes `AppState` and its
/// constructors, while this handle is a process singleton (cheap `Arc` clone).
pub fn global_platform_manager() -> PlatformManager {
    static GLOBAL: OnceLock<PlatformManager> = OnceLock::new();
    GLOBAL.get_or_init(PlatformManager::new).clone_ref()
}
