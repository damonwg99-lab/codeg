import { describe, expect, it } from "vitest"

import ar from "@/i18n/messages/ar.json"
import de from "@/i18n/messages/de.json"
import en from "@/i18n/messages/en.json"
import es from "@/i18n/messages/es.json"
import fr from "@/i18n/messages/fr.json"
import ja from "@/i18n/messages/ja.json"
import ko from "@/i18n/messages/ko.json"
import pt from "@/i18n/messages/pt.json"
import zhCN from "@/i18n/messages/zh-CN.json"
import zhTW from "@/i18n/messages/zh-TW.json"

type MessageNode = string | { [key: string]: MessageNode }

function getPath(node: MessageNode, path: string): unknown {
  return path.split(".").reduce<unknown>((value, key) => {
    if (value && typeof value === "object") {
      return (value as Record<string, unknown>)[key]
    }
    return undefined
  }, node)
}

const LOCALES = [
  ["ar", ar],
  ["de", de],
  ["en", en],
  ["es", es],
  ["fr", fr],
  ["ja", ja],
  ["ko", ko],
  ["pt", pt],
  ["zh-CN", zhCN],
  ["zh-TW", zhTW],
] as const

// ai-platform fork strings live only under the top-level `Platform` namespace
// so upstream message edits cannot conflict with them in every locale file.
const FORK_KEYS = [
  "Platform.search.fileNameMatches",
  "Platform.search.contentMatches",
  "Platform.kb.tabLabel",
  "Platform.chat.mentionGroupContext",
] as const

const LEGACY_NESTED_KEYS = [
  "Folder.search.fileNameMatches",
  "Folder.search.contentMatches",
  "Folder.auxPanel.tabs.knowledgeBase",
  "Folder.chat.messageInput.mentionGroupContext",
] as const

describe("ai-platform i18n namespace", () => {
  it.each(LOCALES)(
    "%s has the fork keys under Platform.*",
    (_locale, messages) => {
      for (const key of FORK_KEYS) {
        expect(typeof getPath(messages as MessageNode, key)).toBe("string")
      }
    }
  )

  it.each(LOCALES)(
    "%s keeps fork-only keys out of upstream namespaces",
    (_locale, messages) => {
      for (const key of LEGACY_NESTED_KEYS) {
        expect(getPath(messages as MessageNode, key)).toBeUndefined()
      }
    }
  )
})
