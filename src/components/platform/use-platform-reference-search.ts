"use client"

/**
 * [ai-platform] Knowledge-base documents for the composer's `@` panel.
 *
 * Upstream's `useReferenceSearch` stays untouched: this wrapper calls it and
 * prepends the fork's `context` suggestion group (built from the project's KB
 * documents) to every snapshot, preserving upstream's referentially stable
 * search callback and abort/disabled semantics.
 */

import { useCallback, useEffect, useLayoutEffect, useRef } from "react"

import { useReferenceSearch } from "@/components/chat/composer/use-reference-search"
import type {
  ReferenceGroupLabels,
  UseReferenceSearchOptions,
} from "@/components/chat/composer/use-reference-search"
import type {
  ReferenceSearch,
  SuggestionGroup,
} from "@/components/chat/composer/suggestion/types"
import { kbDocToSuggestion, matchesKbDoc } from "@/lib/platform/kb-suggestion"
import type { KnowledgeDocInfo } from "@/lib/platform/types"

/** Mirrors upstream's per-group cap. */
const MAX_CONTEXT_SUGGESTIONS = 50

export type PlatformReferenceGroupLabels = ReferenceGroupLabels & {
  context: string
}

export const DEFAULT_PLATFORM_GROUP_LABELS: PlatformReferenceGroupLabels = {
  file: "Files",
  agent: "Agents",
  assistant: "Assistants",
  session: "Sessions",
  commit: "Commits",
  skill: "Skills",
  context: "Context",
}

export interface PlatformReferenceSearchOptions extends Omit<
  UseReferenceSearchOptions,
  "labels"
> {
  labels?: PlatformReferenceGroupLabels
  kbDocs?: KnowledgeDocInfo[] | null
}

/** Pure KB-group builder, matching the fork's `context` group shape. */
export function buildKbReferenceGroup(
  query: string,
  kbDocs: KnowledgeDocInfo[] | null | undefined,
  labels: PlatformReferenceGroupLabels = DEFAULT_PLATFORM_GROUP_LABELS
): SuggestionGroup {
  const q = query.trim().toLowerCase()
  const matches = (kbDocs ?? [])
    .filter((doc) => matchesKbDoc(doc, q))
    .map((doc) => kbDocToSuggestion(doc))
  return {
    kind: "context",
    label: labels.context || "Knowledge Docs",
    items: matches.slice(0, MAX_CONTEXT_SUGGESTIONS),
    truncated: matches.length > MAX_CONTEXT_SUGGESTIONS,
  }
}

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect

export function usePlatformReferenceSearch({
  defaultPath,
  enabled = true,
  labels,
  excludeAssistantUid = null,
  primaryAssistantName,
  folders,
  kbDocs,
}: PlatformReferenceSearchOptions): ReferenceSearch {
  const baseSearch = useReferenceSearch({
    defaultPath,
    enabled,
    labels,
    excludeAssistantUid,
    primaryAssistantName,
    folders,
  })

  const labelsRef = useRef(labels)
  const kbDocsRef = useRef(kbDocs)
  const enabledRef = useRef(enabled)

  // Same commit-accurate enabled mirror as upstream: the search guard must not
  // lag a toggle behind a passive effect when an in-flight render resolves.
  useIsomorphicLayoutEffect(() => {
    enabledRef.current = enabled
  }, [enabled])

  useEffect(() => {
    labelsRef.current = labels
    kbDocsRef.current = kbDocs
  }, [labels, kbDocs])

  return useCallback<ReferenceSearch>(
    (query, signal, kinds, onUpdate) => {
      if (!enabledRef.current || signal?.aborted) return []

      const kbGroup = buildKbReferenceGroup(
        query,
        kbDocsRef.current,
        labelsRef.current ?? DEFAULT_PLATFORM_GROUP_LABELS
      )
      const merge = (groups: SuggestionGroup[]) =>
        signal?.aborted ? [] : [kbGroup, ...groups]
      const publish = onUpdate
        ? (groups: SuggestionGroup[]) => {
            if (!signal?.aborted) onUpdate(merge(groups))
          }
        : undefined

      const result = baseSearch(query, signal, kinds, publish)
      if (Array.isArray(result)) return merge(result)
      return result.then(merge)
    },
    [baseSearch]
  )
}
