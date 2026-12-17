"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { Check, ChevronDown, GitBranch } from "lucide-react"
import { useTranslations } from "next-intl"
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

export interface GitRepoScopeOption {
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
    .replace(/[\\/]+$/, "")
    .toLowerCase()
}

function folderDisplayName(folder: FolderDetail): string {
  const path = folder.path ?? ""
  const fallback = path.split(/[\\/]/).filter(Boolean).pop() ?? path
  return folder.name || fallback || path
}

/**
 * Build the repositories a changes tab may scope itself to: the active folder
 * (always first, so worktrees and plain folders keep working), the project
 * root, and the project's registered sub-repos. Pure and deduplicated by folder
 * id AND normalized path, mirroring the top-bar RepoSelector.
 */
export function buildGitRepoScopeOptions(
  activeFolder: FolderDetail | null,
  allFolders: readonly FolderDetail[],
  projectRepos: readonly ProjectRepoFolderRef[],
  projectRootFolderId?: number | null
): GitRepoScopeOption[] {
  const options: GitRepoScopeOption[] = []
  const seenIds = new Set<number>()
  const seenPaths = new Set<string>()
  const foldersById = new Map(allFolders.map((folder) => [folder.id, folder]))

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

/**
 * Local repo scope for the changes tab. Selecting a repo only changes this
 * tab's target folder; the global active folder is untouched. The selection
 * is scoped to the active folder, so switching the global active folder
 * returns the changes tab to following it.
 */
export function useChangesRepoScope(activeFolder: FolderDetail | null): {
  targetFolder: FolderDetail | null
  options: GitRepoScopeOption[]
  selectFolder: (folder: FolderDetail) => void
} {
  const platform = usePlatformOptional()
  const allFolders = useAppWorkspaceStore((s) => s.allFolders)
  const projectRepos = platform?.activeProjectRepos ?? EMPTY_PROJECT_REPOS
  const projectRootFolderId = platform?.activeProject?.folderId ?? null

  const options = useMemo(
    () =>
      buildGitRepoScopeOptions(
        activeFolder,
        allFolders,
        projectRepos,
        projectRootFolderId
      ),
    [activeFolder, allFolders, projectRepos, projectRootFolderId]
  )

  const activeFolderId = activeFolder?.id ?? null
  const [selection, setSelection] = useState<{
    activeFolderId: number | null
    folderId: number
  } | null>(null)

  // Clear the local selection whenever the global active folder changes, so
  // returning to a previous folder later follows it again instead of reviving
  // an old pick from the first visit.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSelection(null)
  }, [activeFolderId])

  // Still guard synchronously during the render before that effect runs.
  const selectedFolderId =
    selection && selection.activeFolderId === activeFolderId
      ? selection.folderId
      : null

  const targetFolder = useMemo(() => {
    if (selectedFolderId == null) return activeFolder
    const selected = options.find(
      (option) => option.folder.id === selectedFolderId
    )
    return selected?.folder ?? activeFolder
  }, [activeFolder, options, selectedFolderId])

  const selectFolder = useCallback(
    (folder: FolderDetail) => {
      setSelection({ activeFolderId, folderId: folder.id })
    },
    [activeFolderId]
  )

  return { targetFolder, options, selectFolder }
}

interface GitChangesRepoSwitcherProps {
  options: GitRepoScopeOption[]
  targetFolder: FolderDetail | null
  onSelect: (folder: FolderDetail) => void
}

export function GitChangesRepoSwitcher({
  options,
  targetFolder,
  onSelect,
}: GitChangesRepoSwitcherProps) {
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
