"use client"

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react"

import { getActiveRemoteConnectionId } from "@/lib/transport"
import { useWorkbenchRouteStore } from "@/stores/workbench-route-store"

/**
 * The view occupying the main content region. `"conversations"` is the default
 * workspace (folder/conversation tabs); every other id is a full-page "route"
 * rendered in place of it (see WORKBENCH_ROUTES in workbench-content.tsx).
 *
 * To add a future left-sidebar route: extend this union, register a page
 * component in WORKBENCH_ROUTES, and add a SidebarNavButton that calls
 * `setRoute("<id>")`. Nothing else needs to change.
 */
export type WorkbenchRouteId =
  | "conversations"
  | "personalAgent"
  | "automations"
  | "project-list"
  | "project-detail"
  | "create-project"
  | "task-kanban"
  | "task-detail"
  | "create-task"
  | "archive-view"
  | "tasks"
  | "forge"
  | "tokenUsage"
  | "usageLimits"
  | "canvas"
  | "harness"
  /** An extension's full page (plan deltas D44): which one is kept in
   *  memory by the extensions store (`pageTarget`), not in the route. */
  | "extension"
  /** None of these on screen: the phone UI's own screens (its inbox, its
   *  conversation list, "me") — no conversation and no page is shown. */
  | "away"

interface WorkbenchRouteContextValue {
  routeId: WorkbenchRouteId
  /** Route params (id, projectId, taskId, etc.) for the active route. */
  routeParams: Record<string, string | number>
  /** The route the user navigated FROM (for back-button logic).
   *  Null means no recorded origin — fall back to default. */
  fromRoute: WorkbenchRouteId | null
  /** Params of the origin route (e.g. { projectId } for task-kanban). */
  fromParams: Record<string, string | number>
  /** Convenience for the common branch — `routeId === "conversations"`. */
  isConversations: boolean
  /**
   * Navigate to a workbench route.
   *  - Passing `from` records the origin so `back()` can return to it (the
   *    list → detail drill replaces the detail in place).
   *  - Without `from`, opens a fresh top-level page like the sidebar entries.
   */
  setRoute: (
    id: WorkbenchRouteId,
    params?: Record<string, string | number>,
    from?: {
      routeId: WorkbenchRouteId
      params?: Record<string, string | number>
    }
  ) => void
  /** Sugar for returning to the conversation workspace. */
  openConversations: () => void
  /** Pop back to the recorded origin route (no-op if none). */
  back: () => void
}

const WorkbenchRouteContext = createContext<WorkbenchRouteContextValue | null>(
  null
)

/**
 * Drives which view fills the main content region. This mirrors the codebase's
 * lifted-state idiom (search-dialog-context): the trigger lives in the sidebar
 * (which unmounts when collapsed) while the content swap is owned by
 * WorkspaceContent — both read this single source of truth.
 *
 * State is in-memory, but for one thing kept for next time: which of the two
 * home views — the conversations or the assistants page — was shown last,
 * which the window opens on again (a reload included). Every other route is
 * a place visited from one of them and is not kept. Static export rules out
 * URL route segments, and the established pattern here is in-memory context
 * rather than query params.
 */
export function useWorkbenchRoute() {
  const ctx = useOptionalWorkbenchRoute()
  if (!ctx) {
    throw new Error(
      "useWorkbenchRoute must be used within WorkbenchRouteProvider"
    )
  }
  return ctx
}

/**
 * The route, or `null` outside the workspace layout.
 *
 * Null is a supported answer, not a failure: transcript surfaces also render
 * in windows that have no workbench at all (the pet panel, the standalone
 * commit / merge windows), and asking "is the file column reachable from
 * here?" has to be answerable there too — see `use-open-file-target.ts`.
 */
export function useOptionalWorkbenchRoute(): WorkbenchRouteContextValue | null {
  return useContext(WorkbenchRouteContext)
}

/** The home views: the one shown last is opened on next time. */
const HOME_ROUTES: ReadonlySet<WorkbenchRouteId> = new Set([
  "conversations",
  "personalAgent",
])

/** Per backend: a remote workspace's window keeps its own. */
function lastViewKey(): string {
  const remoteId = getActiveRemoteConnectionId()
  return `workspace:last-view:${remoteId ? `remote-${remoteId}` : "local"}`
}

/** The home view shown last here, or the conversations. */
export function lastHomeRoute(): WorkbenchRouteId {
  try {
    const kept = window.localStorage.getItem(lastViewKey())
    return kept === "personalAgent" ? kept : "conversations"
  } catch {
    return "conversations"
  }
}

function keepHomeRoute(id: WorkbenchRouteId) {
  if (!HOME_ROUTES.has(id)) return
  try {
    window.localStorage.setItem(lastViewKey(), id)
  } catch {
    // Not kept; this window shows it all the same.
  }
}

type RouteRequestListener = (id: WorkbenchRouteId) => void
const routeRequestListeners = new Set<RouteRequestListener>()

/**
 * Every request to change the route — `setRoute`, `openConversations` — as
 * it is made, including one for the route already shown. For a host that
 * navigates by itself (the phone UI, where the pages are screens on a stack
 * and "the conversations" means the conversation just opened): the route
 * still changes as asked; the listener moves its own navigation along.
 */
export function subscribeWorkbenchRouteRequests(
  listener: RouteRequestListener
): () => void {
  routeRequestListeners.add(listener)
  return () => {
    routeRequestListeners.delete(listener)
  }
}

function requestRoute(id: WorkbenchRouteId) {
  for (const listener of [...routeRequestListeners]) listener(id)
}

export function WorkbenchRouteProvider({
  children,
  keepHome = true,
}: {
  children: ReactNode
  /** Keep the home view shown last for the next opening (the workspace's
   *  windows). Off for the phone UI, whose route follows its own tabs and
   *  must not decide where the workspace opens next. */
  keepHome?: boolean
}) {
  const [routeId, setRouteId] = useState<WorkbenchRouteId>(() =>
    typeof window === "undefined" || !keepHome
      ? "conversations"
      : lastHomeRoute()
  )
  useEffect(() => {
    if (keepHome) keepHomeRoute(routeId)
  }, [keepHome, routeId])

  // [ai-platform] Route params + back stack, layered on main's provider.
  const [routeParams, setRouteParams] = useState<
    Record<string, string | number>
  >({})
  const [fromRoute, setFromRoute] = useState<WorkbenchRouteId | null>(null)
  const [fromParams, setFromParams] = useState<Record<string, string | number>>(
    {}
  )

  const openConversations = useCallback(() => {
    setRouteId("conversations")
    setRouteParams({})
    setFromRoute(null)
    setFromParams({})
    requestRoute("conversations")
  }, [])

  const setRoute = useCallback(
    (
      id: WorkbenchRouteId,
      params?: Record<string, string | number>,
      from?: {
        routeId: WorkbenchRouteId
        params?: Record<string, string | number>
      }
    ) => {
      if (id === "conversations") {
        openConversations()
        return
      }
      setRouteId(id)
      requestRoute(id)
      setRouteParams(params ?? {})
      setFromRoute(from?.routeId ?? null)
      setFromParams(from?.params ?? {})
    },
    [openConversations]
  )

  const back = useCallback(() => {
    if (fromRoute == null) return
    setRouteId(fromRoute)
    requestRoute(fromRoute)
    setRouteParams(fromParams)
    setFromRoute(null)
    setFromParams({})
  }, [fromRoute, fromParams])

  // Told outside React too: the presence heartbeat reports the session in
  // front only while the conversations are what this window shows.
  useEffect(() => {
    useWorkbenchRouteStore.setState({ route: routeId })
    return () => useWorkbenchRouteStore.setState({ route: null })
  }, [routeId])
  useEffect(() => {
    useWorkbenchRouteStore.setState({ openConversations })
    return () => useWorkbenchRouteStore.setState({ openConversations: null })
  }, [openConversations])

  const value = useMemo<WorkbenchRouteContextValue>(
    () => ({
      routeId,
      routeParams,
      fromRoute,
      fromParams,
      isConversations: routeId === "conversations",
      setRoute,
      openConversations,
      back,
    }),
    [
      routeId,
      routeParams,
      fromRoute,
      fromParams,
      setRoute,
      openConversations,
      back,
    ]
  )

  return (
    <WorkbenchRouteContext.Provider value={value}>
      {children}
    </WorkbenchRouteContext.Provider>
  )
}
