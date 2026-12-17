import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { NextIntlClientProvider } from "next-intl"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { FolderDetail } from "@/lib/types"
import enMessages from "@/i18n/messages/en.json"

const h = vi.hoisted(() => ({
  activeFolder: null as FolderDetail | null,
  allFolders: [] as FolderDetail[],
  requestedPaths: new Set<string>(),
  workspaceStates: new Map<
    string,
    {
      rootPath: string
      seq: number
      version: number
      health: "healthy"
      tree: never[]
      git: {
        path: string
        status: string
        additions: number
        deletions: number
      }[]
      error: null
      degraded: boolean
      isGitRepo: boolean
      requestResync: () => Promise<void>
      restart: () => Promise<void>
      subscribeEnvelopes: () => () => void
    }
  >(),
  openFilePreview: vi.fn(),
  openWorkingTreeDiff: vi.fn(),
}))

const gitCommitMock = vi.hoisted(() =>
  vi.fn(async () => ({ committed_files: 1 }))
)

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  gitCommit: gitCommitMock,
  gitGenerateCommitMessage: vi.fn(),
  gitGenerateCommitMessageCancel: vi.fn(async () => {}),
}))

vi.mock("@/stores/app-workspace-store", () => ({
  useAppWorkspaceStore: (
    selector: (s: { allFolders: FolderDetail[] }) => unknown
  ) => selector({ allFolders: h.allFolders }),
}))

vi.mock("@/contexts/platform-context", () => ({
  usePlatformOptional: () => ({
    activeProject: { folderId: 1 },
    activeProjectRepos: [{ folderId: 2 }],
  }),
}))

vi.mock("@/contexts/active-folder-context", () => ({
  useActiveFolder: () => ({ activeFolder: h.activeFolder }),
}))

vi.mock("@/hooks/use-workspace-state-store", () => ({
  useWorkspaceStateStore: (path: string | null) => {
    if (path) h.requestedPaths.add(path)
    const key = path ?? ""
    const cached = h.workspaceStates.get(key)
    if (cached) return cached
    const isRepoA = path === "/repo-a"
    const state = {
      rootPath: key,
      seq: 1,
      version: 1,
      health: "healthy" as const,
      tree: [],
      git: isRepoA
        ? [{ path: "a.ts", status: "M", additions: 1, deletions: 0 }]
        : [],
      error: null,
      degraded: false,
      isGitRepo: isRepoA,
      requestResync: async () => {},
      restart: async () => {},
      subscribeEnvelopes: () => () => {},
    }
    h.workspaceStates.set(key, state)
    return state
  },
}))

vi.mock("@/hooks/use-git-quick-actions", () => ({
  useGitQuickActions: () => ({
    running: false,
    runGitTask: vi.fn(),
    pull: vi.fn(),
    fetchAll: vi.fn(),
    updateBranch: vi.fn(),
    reportConflict: vi.fn(),
    openCommitWindow: vi.fn(),
    openPushWindow: vi.fn(),
    openStashDialog: vi.fn(),
    openUnstashWindow: vi.fn(),
    dialogs: null,
  }),
}))

vi.mock("@/contexts/tab-context", () => ({
  useTabStore: (selector: (s: { tabs: []; activeTabId: null }) => unknown) =>
    selector({ tabs: [], activeTabId: null }),
}))

vi.mock("@/contexts/workspace-context", () => ({
  useWorkspaceActions: () => ({
    openFilePreview: h.openFilePreview,
    openWorkingTreeDiff: h.openWorkingTreeDiff,
  }),
}))

vi.mock("@/components/ui/context-menu", () => ({
  ContextMenu: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  ContextMenuTrigger: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
  ContextMenuContent: () => null,
  ContextMenuItem: () => null,
}))

vi.mock("@/components/ai-elements/file-tree", () => ({
  FileTree: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  FileTreeFolder: ({
    name,
    children,
  }: {
    name: string
    children: React.ReactNode
  }) => (
    <div>
      <span>{name}</span>
      {children}
    </div>
  ),
  FileTreeFile: ({
    name,
    children,
    onClick,
  }: {
    name: string
    children?: React.ReactNode
    onClick?: () => void
  }) => (
    <div onClick={onClick} role="button" aria-label={name}>
      {children ?? name}
    </div>
  ),
  FileTreeIcon: ({ children }: { children?: React.ReactNode }) => (
    <span>{children}</span>
  ),
  useFileTreeDepth: () => 1,
  fileTreeRowIndentStyle: () => ({}),
}))

import { GitChangesTab } from "./aux-panel-git-changes-tab"
import { resetRightPanelFolderScope } from "./right-panel-folder-scope"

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

const root = folder(1, "multi", "/root")
const repoA = folder(2, "repo-a", "/repo-a")

beforeEach(() => {
  resetRightPanelFolderScope()
  h.activeFolder = root
  h.allFolders = [root, repoA]
  h.requestedPaths.clear()
  h.workspaceStates.clear()
  h.openFilePreview.mockClear()
  h.openWorkingTreeDiff.mockClear()
  gitCommitMock.mockClear()
})

describe("GitChangesTab local repo scope", () => {
  it("lists sub-repos from a non-git root and commits/diffs against the selected repo", async () => {
    const user = userEvent.setup()
    render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <GitChangesTab />
      </NextIntlClientProvider>
    )

    // Root is not a git repo, yet the switcher is available.
    expect(
      screen.getByRole("button", { name: "Select repo" })
    ).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Select repo" }))
    await user.click(await screen.findByRole("menuitem", { name: /repo-a/ }))

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "a.ts" })).toBeInTheDocument()
    )
    expect(h.requestedPaths.has("/root")).toBe(true)
    expect(h.requestedPaths.has("/repo-a")).toBe(true)

    fireEvent.click(screen.getByRole("button", { name: "a.ts" }))
    expect(h.openWorkingTreeDiff).toHaveBeenCalledWith("a.ts", {
      folderId: 2,
    })

    const input = screen.getByPlaceholderText(
      "Commit message (Enter to commit)"
    )
    fireEvent.change(input, { target: { value: "update a" } })
    await act(async () => {
      fireEvent.keyDown(input, { key: "Enter" })
    })
    expect(gitCommitMock).toHaveBeenCalledWith(
      "/repo-a",
      "update a",
      ["a.ts"],
      2
    )
  })
})
