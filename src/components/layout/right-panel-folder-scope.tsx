"use client"

import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react"
import { Check, ChevronDown, GitBranch } from "lucide-react"
import { useTranslations } from "next-intl"
import { create } from "zustand"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { usePlatformOptional } from "@/contexts/platform-context"
import { useAppWorkspaceStore } from "@/stores/app-workspace-store"
import type { FolderDetail } from "@/lib/types"
import { cn } from "@/lib/utils"

export interface RightPanelFolderScopeOption {
  folder: FolderDetail
  name: string
}

interface ProjectRepoFolderRef {
  folderId?: number | null
}

const EMPTY_PROJECT_REPOS: readonly ProjectRepoFolderRef[] = []

function normalizeRepoPath(path: string | null | undefined): string {
  return (path ?? "")
    .trim()
    .replace(/\\/g, "/")
    .replace(/\/+$/, "")
    .toLowerCase()
}

function folderDisplayName(folder: FolderDetail): string {
  const path = folder.path ?? ""
  const fallback = path.split(/[\\/]/).filter(Boolean).pop() ?? path
  return folder.name || fallback || path
}

/**
 * Build the folders a right-panel content tab may scope itself to: the active
 * folder (always first, so worktrees and plain folders keep working), the
 * project root, and the project's registered sub-repos. Pure and deduplicated
 * by folder id AND normalized path, mirroring the top-bar RepoSelector.
 */
export function buildRightPanelFolderScopeOptions(
  activeFolder: FolderDetail | null,
  allFolders: readonly FolderDetail[] | null | undefined,
  projectRepos: readonly ProjectRepoFolderRef[],
  projectRootFolderId?: number | null
): RightPanelFolderScopeOption[] {
  const options: RightPanelFolderScopeOption[] = []
  const seenIds = new Set<number>()
  const seenPaths = new Set<string>()
  const foldersById = new Map(
    (allFolders ?? []).map((folder) => [folder.id, folder])
  )

  const pushFolder = (folder: FolderDetail | null | undefined) => {
    if (!folder || folder.id == null) return
    const pathKey = normalizeRepoPath(folder.path)
    if (seenIds.has(folder.id)) return
    if (pathKey && seenPaths.has(pathKey)) return
    seenIds.add(folder.id)
    if (pathKey) seenPaths.add(pathKey)
    options.push({ folder, name: folderDisplayName(folder) })
  }

  pushFolder(activeFolder)
  if (projectRootFolderId != null) {
    pushFolder(foldersById.get(projectRootFolderId))
  }
  for (const repo of projectRepos) {
    if (repo.folderId != null) {
      pushFolder(foldersById.get(repo.folderId))
    }
  }

  return options
}

interface FolderScopeStoreState {
  /** The global active folder the local pick was made under. */
  activeFolderId: number | null
  /** The locally picked folder, or null while following the active folder. */
  selectedFolderId: number | null
}

const useFolderScopeStore = create<FolderScopeStoreState>()(() => ({
  activeFolderId: null,
  selectedFolderId: null,
}))

function selectFolderScope(activeFolderId: number | null, folderId: number) {
  useFolderScopeStore.setState({
    activeFolderId,
    selectedFolderId: folderId,
  })
}

function clearFolderScope() {
  const state = useFolderScopeStore.getState()
  if (state.activeFolderId === null && state.selectedFolderId === null) return
  useFolderScopeStore.setState({
    activeFolderId: null,
    selectedFolderId: null,
  })
}

/** Test helper: drop any shared right-panel folder pick. */
export function resetRightPanelFolderScope() {
  useFolderScopeStore.setState({
    activeFolderId: null,
    selectedFolderId: null,
  })
}

/**
 * Shared folder/repo scope for the right panel's folder-content tabs
 * (files / changes / commits). Selecting a folder affects every participating
 * tab at once and never mutates the global active folder. The pick is scoped
 * to the active folder: when the global active folder changes, the tabs return
 * to following it.
 */
export function useRightPanelFolderScope(activeFolder: FolderDetail | null): {
  targetFolder: FolderDetail | null
  options: RightPanelFolderScopeOption[]
  selectFolder: (folder: FolderDetail) => void
  followActiveFolder: () => void
  isOverridden: boolean
} {
  const platform = usePlatformOptional()
  const allFolders = useAppWorkspaceStore((s) => s.allFolders)
  const projectRepos = platform?.activeProjectRepos ?? EMPTY_PROJECT_REPOS
  const projectRootFolderId = platform?.activeProject?.folderId ?? null

  const options = useMemo(
    () =>
      buildRightPanelFolderScopeOptions(
        activeFolder,
        allFolders,
        projectRepos,
        projectRootFolderId
      ),
    [activeFolder, allFolders, projectRepos, projectRootFolderId]
  )

  const activeFolderId = activeFolder?.id ?? null
  // A newly mounted tab (lazy tab first view, panel reopened) must adopt the
  // shared pick made under the SAME active folder; only an actual active-folder
  // change clears it. Track the observed active id per hook instance.
  const [observedActiveFolderId, setObservedActiveFolderId] = useState<
    number | null
  >(activeFolderId)
  const activeFolderChanged = observedActiveFolderId !== activeFolderId
  if (activeFolderChanged) {
    setObservedActiveFolderId(activeFolderId)
  }

  const storedSelectedFolderId = useFolderScopeStore((s) =>
    s.activeFolderId === activeFolderId ? s.selectedFolderId : null
  )
  const selectedFolderId = activeFolderChanged ? null : storedSelectedFolderId

  useEffect(() => {
    const state = useFolderScopeStore.getState()
    if (
      state.selectedFolderId != null &&
      state.activeFolderId !== activeFolderId
    ) {
      clearFolderScope()
    }
  }, [activeFolderId])

  const targetFolder = useMemo(() => {
    if (!activeFolder) return null
    if (selectedFolderId == null) return activeFolder
    return (
      options.find((option) => option.folder.id === selectedFolderId)?.folder ??
      activeFolder
    )
  }, [activeFolder, options, selectedFolderId])

  const selectFolder = useCallback(
    (folder: FolderDetail) => {
      if (folder.id === activeFolderId) {
        clearFolderScope()
        return
      }
      selectFolderScope(activeFolderId, folder.id)
    },
    [activeFolderId]
  )

  const followActiveFolder = useCallback(() => {
    clearFolderScope()
  }, [])

  return {
    targetFolder,
    options,
    selectFolder,
    followActiveFolder,
    isOverridden:
      selectedFolderId != null &&
      targetFolder != null &&
      targetFolder.id !== activeFolderId,
  }
}

/**
 * Render an aux-panel branch body below the shared right-panel scope bar while
 * keeping the branch's own JSX layout unchanged.
 */
export function withScopeBar(
  scopeBar: ReactNode,
  content: ReactNode
): ReactNode {
  return (
    <>
      {scopeBar}
      {content}
    </>
  )
}

/**
 * Per-tab view of the shared right-panel folder scope: the deferred folder the
 * tab renders, its stale flag and the ready-to-render switcher bar. Keeps the
 * files / changes / commits tabs down to a single hook call + `{scopeBar}`.
 */
export function useRightPanelScopedFolder(activeFolder: FolderDetail | null) {
  const repoScope = useRightPanelFolderScope(activeFolder)
  const liveFolder = repoScope.targetFolder
  const folder = useDeferredValue(liveFolder)
  const folderStale = liveFolder?.id !== folder?.id
  const scopeBar = (
    <RightPanelFolderScopeBar
      options={repoScope.options}
      targetFolder={liveFolder}
      onSelect={repoScope.selectFolder}
    />
  )
  return { ...repoScope, folder, liveFolder, folderStale, scopeBar }
}

interface RightPanelFolderScopeBarProps {
  options: RightPanelFolderScopeOption[]
  targetFolder: FolderDetail | null
  onSelect: (folder: FolderDetail) => void
}

export function RightPanelFolderScopeBar({
  options,
  targetFolder,
  onSelect,
}: RightPanelFolderScopeBarProps) {
  const t = useTranslations("Platform")

  if (options.length <= 1 || !targetFolder) return null

  const targetName =
    options.find((option) => option.folder.id === targetFolder.id)?.name ??
    folderDisplayName(targetFolder)

  return (
    <div className="flex min-h-9 shrink-0 items-center border-b border-border/50 px-2 py-1">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 min-w-0 flex-1 justify-start gap-1.5 px-1.5 text-xs font-medium"
            title={targetFolder.path}
            aria-label={t("repoSelector.placeholder")}
          >
            <GitBranch className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate text-left">
              {targetName}
            </span>
            <ChevronDown className="h-3 w-3 shrink-0 opacity-60" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-56">
          {options.map((option) => {
            const selected = option.folder.id === targetFolder.id
            return (
              <DropdownMenuItem
                key={option.folder.id}
                className="gap-2"
                title={option.folder.path}
                onSelect={() => onSelect(option.folder)}
              >
                <GitBranch
                  className={cn(
                    "h-3.5 w-3.5 shrink-0",
                    selected ? "opacity-100" : "opacity-40"
                  )}
                />
                <span className="min-w-0 flex-1 truncate">{option.name}</span>
                {selected && <Check className="h-3.5 w-3.5 shrink-0" />}
              </DropdownMenuItem>
            )
          })}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
