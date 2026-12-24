"use client"

/**
 * [ai-platform] Fork-owned full-page workbench routes: the pages, title strips
 * and chrome actions for project / task / archive routes. Kept outside
 * upstream's `workbench-content.tsx` registry so the shared file only needs
 * three spread entries; route params come from the fork's route extension
 * hook, while shared route chrome keeps using upstream's context.
 */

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
import type { WorkbenchChromeActionsProps } from "@/components/workbench/workbench-content"
import type { WorkbenchRouteId } from "@/contexts/workbench-route-context"
import { usePlatformWorkbenchRoute } from "@/contexts/platform-workbench-route-context"
import { ArchiveView } from "@/components/platform/archive-view"
import { CreateProjectForm } from "@/components/platform/create-project-form"
import { CreateTaskForm } from "@/components/platform/create-task-form"
import { ProjectDetail } from "@/components/platform/project-detail"
import { ProjectList } from "@/components/platform/project-list"
import { TaskDetail } from "@/components/platform/task-detail"
import { TaskKanban } from "@/components/platform/task-kanban"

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

// ─── Platform route wrappers ─────────────────────────────────────────────────
// Each wrapper reads route params from the fork's route extension hook and
// forwards them to the underlying page component. Plain components (ProjectList,
// CreateProjectForm) register directly because they don't take params.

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

export const PLATFORM_WORKBENCH_ROUTES: Partial<
  Record<WorkbenchRouteId, ComponentType>
> = {
  "project-list": ProjectList,
  "project-detail": ProjectDetailRoute,
  "create-project": CreateProjectForm,
  "task-kanban": TaskKanbanRoute,
  "task-detail": TaskDetailRoute,
  "create-task": CreateTaskFormRoute,
  "archive-view": ArchiveViewRoute,
}

export const PLATFORM_WORKBENCH_ROUTE_STRIPS: Partial<
  Record<WorkbenchRouteId, ComponentType>
> = {
  "project-list": ProjectListTitle,
  "project-detail": ProjectDetailTitle,
  "create-project": CreateProjectTitle,
  "task-kanban": TaskKanbanTitle,
  "task-detail": TaskDetailTitle,
  "create-task": CreateTaskTitle,
  "archive-view": ArchiveViewTitle,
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

export const PLATFORM_WORKBENCH_ROUTE_CHROME_ACTIONS: Partial<
  Record<WorkbenchRouteId, ComponentType<WorkbenchChromeActionsProps>>
> = {
  "project-list": PlatformBackAction,
  "project-detail": PlatformBackAction,
  "create-project": PlatformBackAction,
  "task-kanban": PlatformBackAction,
  "task-detail": PlatformBackAction,
  "create-task": PlatformBackAction,
  "archive-view": PlatformBackAction,
}
