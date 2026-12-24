import { renderHook } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => {
  const actions = {
    openFilePreview: vi.fn(),
    openWorkingTreeDiff: vi.fn(),
    openBranchDiff: vi.fn(),
    openCommitDiff: vi.fn(),
    openSessionFileDiff: vi.fn(),
  }
  return { actions }
})

vi.mock("@/contexts/workspace-context", () => ({
  useWorkspaceActions: () => mocks.actions,
}))

import { useScopedWorkspaceActions } from "./right-panel-scoped-actions"

describe("useScopedWorkspaceActions", () => {
  it("pre-binds the scoped folder into every folder-aware opener", () => {
    const { result } = renderHook(() => useScopedWorkspaceActions(7))
    const actions = result.current

    actions.openFilePreview("a.ts", { line: 3 })
    actions.openWorkingTreeDiff("a.ts", { mode: "overview" })
    actions.openBranchDiff("feature", "a.ts", { mode: "overview" })
    actions.openCommitDiff("abc", "a.ts", "msg", { folderId: 99 })
    actions.openSessionFileDiff("a.ts", "diff", "group")

    expect(mocks.actions.openFilePreview).toHaveBeenCalledWith("a.ts", {
      line: 3,
      folderId: 7,
    })
    expect(mocks.actions.openWorkingTreeDiff).toHaveBeenCalledWith("a.ts", {
      mode: "overview",
      folderId: 7,
    })
    expect(mocks.actions.openBranchDiff).toHaveBeenCalledWith(
      "feature",
      "a.ts",
      { mode: "overview", folderId: 7 }
    )
    expect(mocks.actions.openCommitDiff).toHaveBeenCalledWith(
      "abc",
      "a.ts",
      "msg",
      { folderId: 7 }
    )
    expect(mocks.actions.openSessionFileDiff).toHaveBeenCalledWith(
      "a.ts",
      "diff",
      "group",
      { folderId: 7 }
    )
  })

  it("returns upstream actions untouched without a scoped folder", () => {
    const { result } = renderHook(() => useScopedWorkspaceActions(null))
    expect(result.current).toBe(mocks.actions)
  })
})
