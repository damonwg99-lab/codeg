"use client"

import { useCallback, type ComponentType } from "react"
import { useTranslations } from "next-intl"
import {
  Archive,
  FilePlus,
  FolderOpen,
  FolderPlus,
  KanbanSquare,
  ListTodo,
  MessagesSquare,
  type LucideIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { type WorkbenchRouteId } from "@/contexts/workbench-route-context"
import { usePlatformWorkbenchRoute } from "@/contexts/platform-workbench-route-context"
import {
  AutomationsPage,
  AutomationsPageTitle,
} from "@/components/automations/automations-page"
import { CanvasPage, CanvasPageTitle } from "@/components/canvas/canvas-page"
import {
  ExtensionPage,
  ExtensionPageTitle,
} from "@/components/extensions/extension-page"
import { ExtensionChromeActions } from "@/components/extensions/page-actions"
import { ForgeChromeActions } from "@/components/forge/forge-chrome-actions"
import { ForgePage, ForgePageTitle } from "@/components/forge/forge-page"
import {
  PersonalAgentChromeActions,
  PersonalAgentPage,
  PersonalAgentPageTitle,
} from "@/components/personal-agent/personal-agent-page"
import { HarnessChromeActions } from "@/components/harness/harness-chrome-actions"
import {
  HarnessPage,
  HarnessPageTitle,
} from "@/components/harness/harness-page"
import { TasksChromeActions } from "@/components/tasks/tasks-chrome-actions"
import { TasksPage, TasksPageTitle } from "@/components/tasks/tasks-page"
import { WorkbenchTitleBackHidden } from "@/components/workbench/workbench-page-title"
import { TokenUsageChromeActions } from "@/components/token-usage/token-usage-chrome-actions"
import {
  TokenUsagePage,
  TokenUsagePageTitle,
} from "@/components/token-usage/token-usage-page"
import {
  UsageLimitsChromeActions,
  UsageLimitsPage,
  UsageLimitsPageTitle,
} from "@/components/usage-limits/usage-limits-page"
import { ProjectList } from "@/components/platform/project-list"
import { ProjectDetail } from "@/components/platform/project-detail"
import { CreateProjectForm } from "@/components/platform/create-project-form"
import { TaskKanban } from "@/components/platform/task-kanban"
import { TaskDetail } from "@/components/platform/task-detail"
import { CreateTaskForm } from "@/components/platform/create-task-form"
import { ArchiveView } from "@/components/platform/archive-view"

/**
 * Registry of full-page routes that take over the main content region. The
 * `"conversations"` route is the default workspace and is intentionally absent
 * here — it is the fallback rendered underneath. To add a new left-sidebar
 * route: extend WorkbenchRouteId, add an entry below, and add a SidebarNavButton
 * that calls `setRoute("<id>")`.
 */

// ─── Platform page titles (window-chrome strip) ──────────────────────────────
// Same chrome-strip idiom as TasksPageTitle: a h-10 band with an icon + title.
// Each platform route gets one so the full-screen overlay reads consistently.

function makePlatformTitle(icon: LucideIcon, labelKey: string) {
  return function PlatformPageTitle() {
    const t = useTranslations("Platform")
    const Icon = icon
    return (
      <div className="flex h-10 shrink-0 items-center gap-2 pl-4">
        <h1 className="flex items-center gap-1.5 text-[0.8125rem] font-semibold leading-none">
          <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
          {t(labelKey as never)}
        </h1>
      </div>
    )
  }
}

const ProjectListTitle = makePlatformTitle(FolderOpen, "nav.projectList")
const ProjectDetailTitle = makePlatformTitle(FolderOpen, "project.detail")
const CreateProjectTitle = makePlatformTitle(FolderPlus, "nav.createProject")
const TaskKanbanTitle = makePlatformTitle(KanbanSquare, "nav.taskKanban")
const TaskDetailTitle = makePlatformTitle(ListTodo, "task.detail")
const CreateTaskTitle = makePlatformTitle(FilePlus, "task.create")
const ArchiveViewTitle = makePlatformTitle(Archive, "task.archivedTasks")
const WORKBENCH_ROUTES: Partial<Record<WorkbenchRouteId, ComponentType>> = {
  personalAgent: PersonalAgentPage,
  automations: AutomationsPage,
  "project-list": ProjectList,
  "project-detail": ProjectDetailRoute,
  "create-project": CreateProjectForm,
  "task-kanban": TaskKanbanRoute,
  "task-detail": TaskDetailRoute,
  "create-task": CreateTaskFormRoute,
  "archive-view": ArchiveViewRoute,
  tasks: TasksPage,
  forge: ForgePage,
  tokenUsage: TokenUsagePage,
  usageLimits: UsageLimitsPage,
  canvas: CanvasPage,
  harness: HarnessPage,
  extension: ExtensionPage,
}

/** Optional per-route content for the window-chrome strip above the page
 *  (the h-10 band the fixed corner overlays sit on) — e.g. the page title. */
const WORKBENCH_ROUTE_STRIPS: Partial<Record<WorkbenchRouteId, ComponentType>> =
  {
    personalAgent: PersonalAgentPageTitle,
    automations: AutomationsPageTitle,
    tasks: TasksPageTitle,
    forge: ForgePageTitle,
    tokenUsage: TokenUsagePageTitle,
    usageLimits: UsageLimitsPageTitle,
    canvas: CanvasPageTitle,
    "project-list": ProjectListTitle,
    "project-detail": ProjectDetailTitle,
    "create-project": CreateProjectTitle,
    "task-kanban": TaskKanbanTitle,
    "task-detail": TaskDetailTitle,
    "create-task": CreateTaskTitle,
    "archive-view": ArchiveViewTitle,
    harness: HarnessPageTitle,
    extension: ExtensionPageTitle,
  }

/** What a chrome cluster hands its route's buttons: the host's own button
 *  metrics, so one component fits both the desktop overlay (`h-6`) and the
 *  mobile title bar (`h-8`) without knowing which it is in. */
export interface WorkbenchChromeActionsProps {
  buttonClassName: string
  iconClassName: string
}

/** Back-to-conversations button shared by platform routes in the right-edge
 *  chrome cluster, next to the settings gear. Mirrors the breadcrumb button
 *  in `WorkbenchPageTitle` so the user can exit from either corner. */
function PlatformBackAction({
  buttonClassName,
  iconClassName,
}: WorkbenchChromeActionsProps) {
  const tTitleBar = useTranslations("Folder.folderTitleBar")
  const { openConversations } = usePlatformWorkbenchRoute()
  const handleClick = useCallback(
    () => openConversations(),
    [openConversations]
  )

  return (
    <Button
      variant="ghost"
      size="icon"
      className={buttonClassName}
      onClick={handleClick}
      title={tTitleBar("backToConversations")}
      aria-label={tTitleBar("backToConversations")}
    >
      <MessagesSquare className={iconClassName} />
    </Button>
  )
}

/** Optional per-route buttons for the window's top-right chrome cluster, drawn
 *  to the LEFT of the settings gear. A full-page route hides the terminal and
 *  aux toggles (they act on the workspace it covers), so its own page-level
 *  controls take that space instead of crowding the page. */
const WORKBENCH_ROUTE_CHROME_ACTIONS: Partial<
  Record<WorkbenchRouteId, ComponentType<WorkbenchChromeActionsProps>>
> = {
  personalAgent: PersonalAgentChromeActions,
  forge: ForgeChromeActions,
  tasks: TasksChromeActions,
  "project-list": PlatformBackAction,
  "project-detail": PlatformBackAction,
  "create-project": PlatformBackAction,
  "task-kanban": PlatformBackAction,
  "task-detail": PlatformBackAction,
  "create-task": PlatformBackAction,
  "archive-view": PlatformBackAction,
  harness: HarnessChromeActions,
  tokenUsage: TokenUsageChromeActions,
  usageLimits: UsageLimitsChromeActions,
  extension: ExtensionChromeActions,
}

/**
 * Renders the active non-conversation route page, or nothing when the
 * conversation workspace is active. The overlay (`./workbench-overlay`) lays
 * this over the (kept-mounted, hidden) conversation surface so live sessions
 * survive the swap. An extension's page is drawn by that host, not here
 * (`ExtensionPages`).
 */
export function WorkbenchRoutePage({
  routeId: shownRoute,
}: {
  /** Draw this route's page rather than the current route's: for a host
   *  that keeps the page on screen by itself (the phone's pushed screen). */
  routeId?: WorkbenchRouteId
} = {}) {
  const { routeId } = usePlatformWorkbenchRoute()
  const Page = WORKBENCH_ROUTES[shownRoute ?? routeId]
  return Page ? <Page /> : null
}

/** The active route's strip content (page title), or nothing. `hideBack`:
 *  without the title's way back to the conversations, for a host whose own
 *  back leaves the page (the phone's screens). */
export function WorkbenchRouteStrip({
  hideBack,
  routeId: shownRoute,
}: {
  hideBack?: boolean
  /** As `WorkbenchRoutePage`'s. */
  routeId?: WorkbenchRouteId
}) {
  const { routeId } = usePlatformWorkbenchRoute()
  const Strip = WORKBENCH_ROUTE_STRIPS[shownRoute ?? routeId]
  if (!Strip) return null
  return hideBack ? (
    <WorkbenchTitleBackHidden>
      <Strip />
    </WorkbenchTitleBackHidden>
  ) : (
    <Strip />
  )
}

/** The active route's chrome-cluster buttons, or nothing. Rendered by both
 *  chrome hosts (RightEdgeChrome on desktop, FolderTitleBar on mobile). */
export function WorkbenchRouteChromeActions({
  routeId: shownRoute,
  ...props
}: WorkbenchChromeActionsProps & {
  /** As `WorkbenchRoutePage`'s. */
  routeId?: WorkbenchRouteId
}) {
  const { routeId } = usePlatformWorkbenchRoute()
  const Actions = WORKBENCH_ROUTE_CHROME_ACTIONS[shownRoute ?? routeId]
  return Actions ? <Actions {...props} /> : null
}

/** Whether the active route contributes chrome-strip content — lets the host
 *  style the band (e.g. its bottom border) only when a title renders. */
export function useHasWorkbenchRouteStrip(): boolean {
  const { routeId } = usePlatformWorkbenchRoute()
  return WORKBENCH_ROUTE_STRIPS[routeId] != null
}

// ─── Platform route wrappers ─────────────────────────────────────────────────
// Each wrapper reads route params from usePlatformWorkbenchRoute() and forwards them to
// the underlying page component. Plain components (ProjectList, CreateProjectForm)
// register directly because they don't take params.

function ProjectDetailRoute() {
  const { routeParams } = usePlatformWorkbenchRoute()
  const id = Number(routeParams.id)
  return Number.isFinite(id) ? <ProjectDetail id={id} /> : null
}

function TaskKanbanRoute() {
  const { routeParams } = usePlatformWorkbenchRoute()
  const projectId = Number(routeParams.projectId)
  return Number.isFinite(projectId) ? (
    <TaskKanban projectId={projectId} />
  ) : null
}

function TaskDetailRoute() {
  const { routeParams } = usePlatformWorkbenchRoute()
  const taskId = Number(routeParams.taskId)
  return Number.isFinite(taskId) ? <TaskDetail taskId={taskId} /> : null
}

function CreateTaskFormRoute() {
  const { routeParams } = usePlatformWorkbenchRoute()
  const projectId = Number(routeParams.projectId)
  return Number.isFinite(projectId) ? (
    <CreateTaskForm projectId={projectId} />
  ) : null
}

function ArchiveViewRoute() {
  const { routeParams } = usePlatformWorkbenchRoute()
  const projectId = Number(routeParams.projectId)
  return Number.isFinite(projectId) ? (
    <ArchiveView
      projectId={projectId}
      searchKeyword={(routeParams.searchKeyword as string) || ""}
      filterType={(routeParams.filterType as string) || "all"}
      filterPriority={(routeParams.filterPriority as string) || "all"}
    />
  ) : null
}
