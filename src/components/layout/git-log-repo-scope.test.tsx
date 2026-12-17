import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { NextIntlClientProvider } from "next-intl"
import { useEffect, type ReactNode } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { FolderDetail, GitLogEntry } from "@/lib/types"
import enMessages from "@/i18n/messages/en.json"

const h = vi.hoisted(() => ({
  activeFolder: null as FolderDetail | null,
  allFolders: [] as FolderDetail[],
  workspaceStates: new Map<
    string,
    {
      rootPath: string
      seq: number
      version: number
      health: "healthy"
      tree: unknown[]
      git: unknown[]
      error: null
      degraded: boolean
      isGitRepo: boolean
      requestResync: () => Promise<void>
      restart: () => Promise<void>
      subscribeEnvelopes: () => () => void
    }
  >(),
  gitLog: vi.fn(async () => ({ entries: [] as GitLogEntry[] })),
  getGitHead: vi.fn(async (path: string) => ({
    is_repo: path === "/repo-a",
    branch: path === "/repo-a" ? "main" : null,
    detached: false,
    short_sha: null as string | null,
  })),
  openCommitDiff: vi.fn(),
  openFilePreview: vi.fn(),
}))

vi.mock("virtua", () => ({
  Virtualizer: ({
    data,
    children,
  }: {
    data: unknown[]
    children: (item: unknown, index: number) => ReactNode
  }) => <>{data.map((item, index) => children(item, index))}</>,
}))

vi.mock("@/components/ui/scroll-area", () => ({
  ScrollArea: ({
    children,
    onViewportRef,
  }: {
    children?: ReactNode
    onViewportRef?: (el: HTMLElement | null) => void
  }) => {
    useEffect(() => {
      onViewportRef?.(document.createElement("div"))
    }, [onViewportRef])
    return <>{children}</>
  },
}))

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  gitLog: h.gitLog,
  getGitHead: h.getGitHead,
  getGitBranch: async (path: string) => (path === "/repo-a" ? "main" : null),
  gitListAllBranches: async (path: string) => ({
    local: path === "/repo-a" ? ["main"] : [],
    remote: [],
    worktree_branches: [],
    main_worktree_branch: null,
  }),
  gitCurrentUser: async () => null,
  gitNewBranch: async () => {},
  gitReset: async () => {},
}))

vi.mock("@/stores/app-workspace-store", () => ({
  useAppWorkspaceStore: (
    selector: (s: {
      allFolders: FolderDetail[]
      gitHeads: Map<number, unknown>
    }) => unknown
  ) => selector({ allFolders: h.allFolders, gitHeads: new Map() }),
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
    const key = path ?? ""
    const cached = h.workspaceStates.get(key)
    if (cached) return cached
    const isRepoA = path === "/repo-a"
    const state = {
      rootPath: key,
      seq: 1,
      version: 1,
      health: "healthy" as const,
      tree: [] as unknown[],
      git: [] as unknown[],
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
    pull: vi.fn(),
    fetchAll: vi.fn(),
    openPushWindow: vi.fn(),
    openStashDialog: vi.fn(),
    openUnstashWindow: vi.fn(),
    dialogs: null,
  }),
}))

vi.mock("@/contexts/workspace-context", () => ({
  useWorkspaceActions: () => ({
    openCommitDiff: h.openCommitDiff,
    openFilePreview: h.openFilePreview,
  }),
}))

vi.mock("@/lib/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/platform")>()),
  subscribe: async () => () => {},
}))

vi.mock("@/components/layout/remote-manage-dialog", () => ({
  RemoteManageDialog: () => null,
}))

import { GitLogTab } from "./aux-panel-git-log-tab"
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

const COMMIT: GitLogEntry = {
  hash: "c3c3c3c",
  full_hash: "c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3",
  author: "Alice",
  date: "2026-09-01T00:00:00Z",
  message: "Add the parser",
  files: [],
  pushed: true,
}

beforeEach(() => {
  resetRightPanelFolderScope()
  window.localStorage.clear()
  h.activeFolder = root
  h.allFolders = [root, repoA]
  h.workspaceStates.clear()
  h.gitLog.mockReset()
  h.gitLog.mockResolvedValue({ entries: [COMMIT] })
  h.getGitHead.mockClear()
  h.openCommitDiff.mockClear()
  h.openFilePreview.mockClear()
})

describe("GitLogTab shared folder scope", () => {
  it("switches from a non-git root to a sibling repo and loads its log", async () => {
    const user = userEvent.setup()
    render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <GitLogTab />
      </NextIntlClientProvider>
    )

    expect(
      screen.getByRole("button", { name: "Select repo" })
    ).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Select repo" }))
    await user.click(await screen.findByRole("menuitem", { name: /repo-a/ }))

    await waitFor(() =>
      expect(screen.getByText("Add the parser")).toBeInTheDocument()
    )
    expect(h.gitLog).toHaveBeenCalledWith(
      "/repo-a",
      100,
      "HEAD",
      undefined,
      0,
      undefined,
      false,
      false
    )
    // Sibling repo (not the global active folder) gets its own HEAD poll.
    await waitFor(() => expect(h.getGitHead).toHaveBeenCalledWith("/repo-a"))
  })
})
