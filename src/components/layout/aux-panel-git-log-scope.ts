"use client"

/**
 * [ai-platform] Fork-only git-log scope helpers: polling a sibling repo's HEAD
 * when the right panel is scoped to a repo other than the globally active
 * folder, so external checkouts still refresh the commit list.
 */

import { useEffect, useState } from "react"

import { getGitHead } from "@/lib/api"
import type { FolderDetail } from "@/lib/types"

export interface ScopedLocalHead {
  folderId: number
  signature: string | null
}

export function useScopedGitLogLocalHead(
  liveFolder: FolderDetail | null,
  activeFolder: FolderDetail | null
): {
  localHeadFolderId: number | null
  localHead: ScopedLocalHead | null
} {
  const localHeadFolderId =
    liveFolder && activeFolder && liveFolder.id !== activeFolder.id
      ? liveFolder.id
      : null
  const localHeadFolderPath =
    localHeadFolderId != null ? (liveFolder?.path ?? null) : null
  const [localHead, setLocalHead] = useState<ScopedLocalHead | null>(null)

  useEffect(() => {
    if (localHeadFolderId == null || !localHeadFolderPath) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | null = null
    const poll = async () => {
      try {
        const head = await getGitHead(localHeadFolderPath)
        if (cancelled) return
        const signature = head.is_repo ? (head.branch ?? head.short_sha) : null
        setLocalHead({ folderId: localHeadFolderId, signature })
        timer = setTimeout(poll, head.is_repo ? 10_000 : 60_000)
      } catch {
        if (!cancelled) timer = setTimeout(poll, 60_000)
      }
    }
    void poll()
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [localHeadFolderId, localHeadFolderPath])

  return { localHeadFolderId, localHead }
}
