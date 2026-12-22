/**
 * [ai-platform] Route ids owned by the fork. Kept outside upstream's
 * `workbench-route-context.tsx` so the upstream file only needs one union
 * member referencing this type.
 */
export type PlatformWorkbenchRouteId =
  | "project-list"
  | "project-detail"
  | "create-project"
  | "task-kanban"
  | "task-detail"
  | "create-task"
  | "archive-view"
