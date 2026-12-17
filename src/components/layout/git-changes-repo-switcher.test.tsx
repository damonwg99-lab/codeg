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
  buildGitRepoScopeOptions,
  GitChangesRepoSwitcher,
  useChangesRepoScope,
} from "./git-changes-repo-switcher"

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
  state.allFolders = [root, repoA, repoB, worktree]
  state.platform = {
    activeProject: { folderId: root.id },
    activeProjectRepos: [{ folderId: repoA.id }, { folderId: repoB.id }],
  }
})

describe("buildGitRepoScopeOptions", () => {
  it("puts the active folder first and appends project repos (including when the root is not a repo)", () => {
    const options = buildGitRepoScopeOptions(root, state.allFolders, [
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
    const options = buildGitRepoScopeOptions(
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
    const rootAlias = folder(9, "root-alias", "D:/Work/multi/")
    const options = buildGitRepoScopeOptions(
      root,
      [...state.allFolders, rootAlias],
      [{ folderId: rootAlias.id }, { folderId: repoA.id }],
      rootAlias.id
    )
    expect(options.map((o) => o.folder.id)).toEqual([root.id, repoA.id])
  })

  it("returns only the active folder when there is no project context", () => {
    const options = buildGitRepoScopeOptions(root, state.allFolders, [])
    expect(options.map((o) => o.folder.id)).toEqual([root.id])
  })
})

describe("useChangesRepoScope", () => {
  it("defaults to the active folder, switches locally, and resets when the active folder changes", () => {
    const { result, rerender } = renderHook(
      ({ activeFolder }) => useChangesRepoScope(activeFolder),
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
})

describe("GitChangesRepoSwitcher", () => {
  it("renders the target repo name when there is more than one option", () => {
    const options = buildGitRepoScopeOptions(root, state.allFolders, [
      { folderId: repoA.id },
      { folderId: repoB.id },
    ])
    const { rerender } = render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <GitChangesRepoSwitcher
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
        <GitChangesRepoSwitcher
          options={buildGitRepoScopeOptions(repoB, state.allFolders, [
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
    const options = buildGitRepoScopeOptions(root, state.allFolders, [])
    render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <GitChangesRepoSwitcher
          options={options}
          targetFolder={root}
          onSelect={() => {}}
        />
      </NextIntlClientProvider>
    )
    expect(screen.queryByRole("button")).not.toBeInTheDocument()
  })
})
