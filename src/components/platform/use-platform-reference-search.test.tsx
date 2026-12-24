import { act, renderHook } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import type {
  ReferenceSearch,
  SuggestionGroup,
} from "@/components/chat/composer/suggestion/types"
import type { KnowledgeDocInfo } from "@/lib/platform/types"

const mocks = vi.hoisted(() => ({
  baseSearch: vi.fn<ReferenceSearch>(),
}))

vi.mock(
  "@/components/chat/composer/use-reference-search",
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import("@/components/chat/composer/use-reference-search")
      >()
    return {
      ...actual,
      useReferenceSearch: () => mocks.baseSearch,
    }
  }
)

import {
  buildKbReferenceGroup,
  DEFAULT_PLATFORM_GROUP_LABELS,
  usePlatformReferenceSearch,
} from "./use-platform-reference-search"

function doc(id: number, title: string): KnowledgeDocInfo {
  return {
    id,
    projectId: 1,
    docType: "design",
    title,
    filePath: `docs/${id}.md`,
    isShared: false,
    tagsJson: null,
    description: null,
    skillName: null,
    taskId: null,
    lastScannedAt: null,
    createdAt: "",
    updatedAt: "",
  }
}

function emptyGroup(kind: SuggestionGroup["kind"]): SuggestionGroup {
  return { kind, label: kind, items: [] }
}

describe("buildKbReferenceGroup", () => {
  it("filters and caps knowledge-base documents under the context group", () => {
    const docs = Array.from({ length: 52 }, (_, index) =>
      doc(index + 1, `Guide ${index + 1}`)
    )
    const all = buildKbReferenceGroup("", docs)
    expect(all.kind).toBe("context")
    expect(all.items).toHaveLength(50)
    expect(all.truncated).toBe(true)
    expect(all.label).toBe("Context")

    const filtered = buildKbReferenceGroup("Guide 51", docs, {
      ...DEFAULT_PLATFORM_GROUP_LABELS,
      context: "知识文档",
    })
    expect(filtered.items.map((item) => item.reference.label)).toEqual([
      "Guide 51",
    ])
    expect(filtered.truncated).toBe(false)
    expect(filtered.label).toBe("知识文档")
  })
})

describe("usePlatformReferenceSearch", () => {
  beforeEach(() => {
    mocks.baseSearch.mockReset()
  })

  it("prepends the context group to partial updates and final results", async () => {
    const baseUpdate: SuggestionGroup = emptyGroup("file")
    mocks.baseSearch.mockImplementation(
      async (_q, _signal, _kinds, onUpdate) => {
        onUpdate?.([baseUpdate])
        return [baseUpdate]
      }
    )
    const { result } = renderHook(() =>
      usePlatformReferenceSearch({
        kbDocs: [doc(1, "Architecture")],
        labels: {
          ...DEFAULT_PLATFORM_GROUP_LABELS,
          context: "Knowledge Docs",
        },
      })
    )

    const updates: SuggestionGroup[][] = []
    let finalGroups: SuggestionGroup[] = []
    await act(async () => {
      finalGroups = (await result.current(
        "Arch",
        undefined,
        undefined,
        (groups) => updates.push(groups)
      )) as SuggestionGroup[]
    })

    expect(updates).toHaveLength(1)
    expect(updates[0].map((group) => group.kind)).toEqual(["context", "file"])
    expect(updates[0][0].items).toHaveLength(1)
    expect(finalGroups.map((group) => group.kind)).toEqual(["context", "file"])
    expect(finalGroups[0].label).toBe("Knowledge Docs")
  })

  it("does not call upstream when disabled or already aborted", async () => {
    const { result } = renderHook(() =>
      usePlatformReferenceSearch({ enabled: false, kbDocs: [doc(1, "KB")] })
    )
    await act(async () => {
      expect(await result.current("kb")).toEqual([])
    })
    expect(mocks.baseSearch).not.toHaveBeenCalled()

    const enabled = renderHook(() =>
      usePlatformReferenceSearch({ enabled: true, kbDocs: [doc(1, "KB")] })
    )
    const controller = new AbortController()
    controller.abort()
    await act(async () => {
      expect(await enabled.result.current("kb", controller.signal)).toEqual([])
    })
    expect(mocks.baseSearch).not.toHaveBeenCalled()
  })

  it("keeps the search callback stable while reading fresh KB docs", async () => {
    mocks.baseSearch.mockImplementation(async () => [emptyGroup("file")])
    const { result, rerender } = renderHook(
      (props: { docs: KnowledgeDocInfo[] }) =>
        usePlatformReferenceSearch({ kbDocs: props.docs }),
      { initialProps: { docs: [doc(1, "Old guide")] } }
    )
    const first = result.current
    rerender({ docs: [doc(2, "New guide")] })
    expect(result.current).toBe(first)

    let groups: SuggestionGroup[] = []
    await act(async () => {
      groups = (await result.current("New")) as SuggestionGroup[]
    })
    expect(groups[0].items.map((item) => item.reference.label)).toEqual([
      "New guide",
    ])
  })
})
