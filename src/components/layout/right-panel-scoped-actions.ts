"use client"

import { useMemo } from "react"

import {
  useWorkspaceActions,
  type WorkspaceActionsValue,
} from "@/contexts/workspace-context"

/**
 * [ai-platform] Pre-bind the right panel's scoped folder to the file/commit
 * openers so shared aux tabs can call the upstream actions unchanged instead
 * of replacing every call site with a folder-id wrapper.
 */
export function useScopedWorkspaceActions(
  folderId: number | null | undefined
): WorkspaceActionsValue {
  const actions = useWorkspaceActions()
  return useMemo(() => {
    if (folderId == null) return actions
    return {
      ...actions,
      openFilePreview: (path, options) =>
        actions.openFilePreview(path, { ...options, folderId }),
      openWorkingTreeDiff: (path, options) =>
        actions.openWorkingTreeDiff(path, { ...options, folderId }),
      openBranchDiff: (branch, path, options) =>
        actions.openBranchDiff(branch, path, { ...options, folderId }),
      openCommitDiff: (commit, path, message, options) =>
        actions.openCommitDiff(commit, path, message, {
          ...options,
          folderId,
        }),
      openSessionFileDiff: (filePath, diffContent, groupLabel, options) =>
        actions.openSessionFileDiff(filePath, diffContent, groupLabel, {
          ...options,
          folderId,
        }),
    }
  }, [actions, folderId])
}
