import { act, render, renderHook, screen } from "@testing-library/react"
import { NextIntlClientProvider } from "next-intl"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { FolderDetail } from "@/lib/types"
import type { ProjectRepoInfo } from "@/lib/platform/types"
import enMessages from "@/i18n/messages/en.json"

const state = vi.hoisted(() => ({
  allFolders: [] as FolderDetail[],
  platform: null as null | {
    activeProject: { folderId: number | null } | null
    activeProjectRepos: Pick<ProjectRepoInfo, "folderId">[]
  },
}))

vi.mock("@/stores/app-workspace-store", () => ({
  useAppWorkspaceStore: (
    selector: (s: { allFolders: FolderDetail[] }) => unknown
  ) => selector({ allFolders: state.allFolders }),
}))

vi.mock("@/contexts/platform-context", () => ({
  usePlatformOptional: () => state.platform,
}))

import {
  buildRightPanelFolderScopeOptions,
  resetRightPanelFolderScope,
  RightPanelFolderScopeBar,
  useRightPanelFolderScope,
} from "./right-panel-folder-scope"

function folder(id: number, name: string, path: string): FolderDetail {
  return {
    id,
    name,
    path,
    git_branch: null,
    default_agent_type: null,
    last_opened_at: "",
    sort_order: 0,
    color: "",
    parent_id: null,
    kind: "regular",
    alias: null,
    group_id: null,
  } as FolderDetail
}

const root = folder(1, "multi", "D:/Work/multi")
const repoA = folder(2, "repo-a", "D:/Work/multi/repo-a")
const repoB = folder(3, "repo-b", "D:/Work/multi/repo-b")
const worktree = folder(4, "repo-a-wt", "D:/Work/repo-a-wt")

beforeEach(() => {
  resetRightPanelFolderScope()
  state.allFolders = [root, repoA, repoB, worktree]
  state.platform = {
    activeProject: { folderId: root.id },
    activeProjectRepos: [{ folderId: repoA.id }, { folderId: repoB.id }],
  }
})

describe("buildRightPanelFolderScopeOptions", () => {
  it("puts the active folder first and appends project repos (including when the root is not a repo)", () => {
    const options = buildRightPanelFolderScopeOptions(root, state.allFolders, [
      { folderId: repoA.id },
      { folderId: repoB.id },
    ])
    expect(options.map((o) => o.folder.id)).toEqual([
      root.id,
      repoA.id,
      repoB.id,
    ])
    expect(options.map((o) => o.name)).toEqual(["multi", "repo-a", "repo-b"])
  })

  it("keeps the active worktree as the default and still offers the project root and repos", () => {
    const options = buildRightPanelFolderScopeOptions(
      worktree,
      state.allFolders,
      [{ folderId: repoA.id }, { folderId: repoB.id }],
      root.id
    )
    expect(options.map((o) => o.folder.id)).toEqual([
      worktree.id,
      root.id,
      repoA.id,
      repoB.id,
    ])
  })

  it("deduplicates a project root registered under another folder row by path", () => {
    const rootAlias = folder(9, "root-alias", "D:\\Work\\multi\\")
    const options = buildRightPanelFolderScopeOptions(
      root,
      [...state.allFolders, rootAlias],
      [{ folderId: rootAlias.id }, { folderId: repoA.id }],
      rootAlias.id
    )
    expect(options.map((o) => o.folder.id)).toEqual([root.id, repoA.id])
  })

  it("treats backslash and forward-slash spellings of the same path as one folder", () => {
    const rootWithBackslashes = folder(8, "multi", "D:\\Work\\multi")
    const options = buildRightPanelFolderScopeOptions(
      rootWithBackslashes,
      [...state.allFolders, rootWithBackslashes],
      [],
      root.id
    )
    // Active root and the project root with the same path collapse to one.
    expect(options).toHaveLength(1)
    expect(options[0].folder.id).toBe(rootWithBackslashes.id)
  })

  it("returns only the active folder when there is no project context", () => {
    const options = buildRightPanelFolderScopeOptions(
      root,
      state.allFolders,
      []
    )
    expect(options.map((o) => o.folder.id)).toEqual([root.id])
  })

  it("tolerates a missing allFolders snapshot", () => {
    const options = buildRightPanelFolderScopeOptions(root, undefined, [])
    expect(options.map((o) => o.folder.id)).toEqual([root.id])
  })
})

describe("useRightPanelFolderScope", () => {
  it("defaults to the active folder, switches locally, and resets when the active folder changes", () => {
    const { result, rerender } = renderHook(
      ({ activeFolder }) => useRightPanelFolderScope(activeFolder),
      { initialProps: { activeFolder: root as FolderDetail | null } }
    )

    expect(result.current.targetFolder?.id).toBe(root.id)
    expect(result.current.options.map((o) => o.folder.id)).toEqual([
      root.id,
      repoA.id,
      repoB.id,
    ])

    act(() => {
      result.current.selectFolder(repoA)
    })
    expect(result.current.targetFolder?.id).toBe(repoA.id)
    expect(result.current.isOverridden).toBe(true)

    // Same active folder: the local selection sticks.
    rerender({ activeFolder: root })
    expect(result.current.targetFolder?.id).toBe(repoA.id)

    // Global active folder changed: back to following it.
    rerender({ activeFolder: repoB })
    expect(result.current.targetFolder?.id).toBe(repoB.id)

    // Returning to the first active folder must follow it too, not revive the
    // old local pick made during the first visit.
    rerender({ activeFolder: root })
    expect(result.current.targetFolder?.id).toBe(root.id)
  })

  it("shares the pick across tabs and lets a late-mounted tab adopt it", () => {
    const changes = renderHook(() => useRightPanelFolderScope(root))
    const commits = renderHook(() => useRightPanelFolderScope(root))

    act(() => {
      changes.result.current.selectFolder(repoA)
    })
    expect(changes.result.current.targetFolder?.id).toBe(repoA.id)
    expect(commits.result.current.targetFolder?.id).toBe(repoA.id)

    // A tab mounting for the first time under the same active folder adopts
    // the shared pick instead of clearing it.
    const files = renderHook(() => useRightPanelFolderScope(root))
    expect(files.result.current.targetFolder?.id).toBe(repoA.id)
  })

  it("clears the shared pick when selecting the active folder", () => {
    const { result } = renderHook(() => useRightPanelFolderScope(root))
    act(() => {
      result.current.selectFolder(repoA)
    })
    act(() => {
      result.current.selectFolder(root)
    })
    expect(result.current.targetFolder?.id).toBe(root.id)
    expect(result.current.isOverridden).toBe(false)
  })

  it("followActiveFolder clears a manual pick (used by file-tree reveal)", () => {
    const { result } = renderHook(() => useRightPanelFolderScope(root))
    act(() => {
      result.current.selectFolder(repoA)
    })
    expect(result.current.isOverridden).toBe(true)
    act(() => {
      result.current.followActiveFolder()
    })
    expect(result.current.targetFolder?.id).toBe(root.id)
    expect(result.current.isOverridden).toBe(false)
  })
})

describe("RightPanelFolderScopeBar", () => {
  it("renders the target repo name when there is more than one option", () => {
    const options = buildRightPanelFolderScopeOptions(root, state.allFolders, [
      { folderId: repoA.id },
      { folderId: repoB.id },
    ])
    const { rerender } = render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <RightPanelFolderScopeBar
          options={options}
          targetFolder={root}
          onSelect={() => {}}
        />
      </NextIntlClientProvider>
    )
    expect(screen.getByText("multi")).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Select repo" })
    ).toBeInTheDocument()

    rerender(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <RightPanelFolderScopeBar
          options={buildRightPanelFolderScopeOptions(repoB, state.allFolders, [
            { folderId: repoA.id },
            { folderId: repoB.id },
          ])}
          targetFolder={repoB}
          onSelect={() => {}}
        />
      </NextIntlClientProvider>
    )
    expect(screen.getByText("repo-b")).toBeInTheDocument()
  })

  it("stays hidden for a single repo", () => {
    const options = buildRightPanelFolderScopeOptions(
      root,
      state.allFolders,
      []
    )
    render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <RightPanelFolderScopeBar
          options={options}
          targetFolder={root}
          onSelect={() => {}}
        />
      </NextIntlClientProvider>
    )
    expect(screen.queryByRole("button")).not.toBeInTheDocument()
  })
})
