"use client"

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react"

import {
  useWorkbenchRoute,
  type WorkbenchRouteId,
} from "@/contexts/workbench-route-context"

type RouteParams = Record<string, string | number>

interface RouteOrigin {
  routeId: WorkbenchRouteId
  params?: RouteParams
}

interface PlatformWorkbenchRouteExtensionValue {
  routeParams: RouteParams
  fromRoute: WorkbenchRouteId | null
  fromParams: RouteParams
  setRoute: (
    id: WorkbenchRouteId,
    params?: RouteParams,
    from?: RouteOrigin
  ) => void
  back: () => void
}

const PlatformWorkbenchRouteExtensionContext =
  createContext<PlatformWorkbenchRouteExtensionValue | null>(null)

/**
 * [ai-platform] Route params + back stack layered OUTSIDE upstream's
 * WorkbenchRouteProvider. Upstream's provider stays untouched; this wrapper
 * only listens to its routeId and clears the fork state when upstream
 * navigates on its own (sidebar entries, phone UI requests, etc.).
 */
export function PlatformWorkbenchRouteExtensionProvider({
  children,
}: {
  children: ReactNode
}) {
  const {
    routeId,
    setRoute: setBaseRoute,
    openConversations: baseOpenConversations,
  } = useWorkbenchRoute()
  const [routeParams, setRouteParams] = useState<RouteParams>({})
  const [fromRoute, setFromRoute] = useState<WorkbenchRouteId | null>(null)
  const [fromParams, setFromParams] = useState<RouteParams>({})
  // Marks the one route change this extension initiated, so the effect below
  // keeps the params it just set instead of treating it as an external clear.
  const lastExtensionRouteRef = useRef<WorkbenchRouteId | null>(null)
  const prevRouteIdRef = useRef<WorkbenchRouteId>(routeId)

  useEffect(() => {
    if (prevRouteIdRef.current === routeId) return
    prevRouteIdRef.current = routeId
    if (lastExtensionRouteRef.current === routeId) {
      lastExtensionRouteRef.current = null
      return
    }
    lastExtensionRouteRef.current = null
    setRouteParams({})
    setFromRoute(null)
    setFromParams({})
  }, [routeId])

  const setRoute = useCallback(
    (id: WorkbenchRouteId, params?: RouteParams, from?: RouteOrigin) => {
      if (id === "conversations") {
        setRouteParams({})
        setFromRoute(null)
        setFromParams({})
        baseOpenConversations()
        return
      }
      lastExtensionRouteRef.current = id
      setRouteParams(params ?? {})
      setFromRoute(from?.routeId ?? null)
      setFromParams(from?.params ?? {})
      setBaseRoute(id)
    },
    [baseOpenConversations, setBaseRoute]
  )

  const back = useCallback(() => {
    if (fromRoute == null) return
    lastExtensionRouteRef.current = fromRoute
    setBaseRoute(fromRoute)
    setRouteParams(fromParams)
    setFromRoute(null)
    setFromParams({})
  }, [fromRoute, fromParams, setBaseRoute])

  const value = useMemo<PlatformWorkbenchRouteExtensionValue>(
    () => ({ routeParams, fromRoute, fromParams, setRoute, back }),
    [routeParams, fromRoute, fromParams, setRoute, back]
  )

  return (
    <PlatformWorkbenchRouteExtensionContext.Provider value={value}>
      {children}
    </PlatformWorkbenchRouteExtensionContext.Provider>
  )
}

/** The fork's route extension state, or null outside its provider. */
export function usePlatformRouteExtension(): PlatformWorkbenchRouteExtensionValue | null {
  return useContext(PlatformWorkbenchRouteExtensionContext)
}

type UpstreamWorkbenchRoute = ReturnType<typeof useWorkbenchRoute>

export type PlatformWorkbenchRouteValue = Omit<
  UpstreamWorkbenchRoute,
  "setRoute"
> & {
  routeParams: RouteParams
  fromRoute: WorkbenchRouteId | null
  fromParams: RouteParams
  setRoute: (
    id: WorkbenchRouteId,
    params?: RouteParams,
    from?: RouteOrigin
  ) => void
  back: () => void
}

/**
 * [ai-platform] The combined workbench route hook for fork components and the
 * fork-touched shared components (workbench-content). Production mounts
 * PlatformWorkbenchRouteExtensionProvider inside PlatformShellProvider; when
 * rendered without it (unit tests, standalone views) it falls back to local
 * params state so callers still work.
 */
export function usePlatformWorkbenchRoute(): PlatformWorkbenchRouteValue {
  const upstream = useWorkbenchRoute()
  const extension = useContext(PlatformWorkbenchRouteExtensionContext)
  const { setRoute: baseSetRoute, openConversations: baseOpenConversations } =
    upstream

  const [fallbackParams, setFallbackParams] = useState<RouteParams>({})
  const [fallbackFromRoute, setFallbackFromRoute] =
    useState<WorkbenchRouteId | null>(null)
  const [fallbackFromParams, setFallbackFromParams] = useState<RouteParams>({})

  const fallbackSetRoute = useCallback(
    (id: WorkbenchRouteId, params?: RouteParams, from?: RouteOrigin) => {
      if (id === "conversations") {
        setFallbackParams({})
        setFallbackFromRoute(null)
        setFallbackFromParams({})
        baseOpenConversations()
        return
      }
      setFallbackParams(params ?? {})
      setFallbackFromRoute(from?.routeId ?? null)
      setFallbackFromParams(from?.params ?? {})
      baseSetRoute(id)
    },
    [baseOpenConversations, baseSetRoute]
  )

  const fallbackBack = useCallback(() => {
    if (fallbackFromRoute == null) return
    baseSetRoute(fallbackFromRoute)
    setFallbackParams(fallbackFromParams)
    setFallbackFromRoute(null)
    setFallbackFromParams({})
  }, [baseSetRoute, fallbackFromParams, fallbackFromRoute])

  if (extension) {
    return {
      ...upstream,
      routeParams: extension.routeParams,
      fromRoute: extension.fromRoute,
      fromParams: extension.fromParams,
      setRoute: extension.setRoute,
      back: extension.back,
    }
  }

  return {
    ...upstream,
    routeParams: fallbackParams,
    fromRoute: fallbackFromRoute,
    fromParams: fallbackFromParams,
    setRoute: fallbackSetRoute,
    back: fallbackBack,
  }
}
