import { cleanup, fireEvent, render } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/transport", () => ({
  getActiveRemoteConnectionId: () => null,
}))

import {
  WorkbenchRouteProvider,
  useWorkbenchRoute,
} from "@/contexts/workbench-route-context"
import {
  PlatformWorkbenchRouteExtensionProvider,
  usePlatformWorkbenchRoute,
} from "@/contexts/platform-workbench-route-context"

function Probe() {
  const route = usePlatformWorkbenchRoute()
  const upstream = useWorkbenchRoute()
  return (
    <div>
      <span data-testid="route">{route.routeId}</span>
      <span data-testid="params">{JSON.stringify(route.routeParams)}</span>
      <span data-testid="from">{String(route.fromRoute)}</span>
      <span data-testid="fromParams">{JSON.stringify(route.fromParams)}</span>
      <button
        onClick={() =>
          route.setRoute(
            "task-detail",
            { id: 5, projectId: 2 },
            { routeId: "project-detail", params: { projectId: 2 } }
          )
        }
      >
        open task
      </button>
      <button onClick={() => route.back()}>back</button>
      <button onClick={() => upstream.setRoute("automations")}>external</button>
    </div>
  )
}

function renderWithExtension() {
  return render(
    <WorkbenchRouteProvider>
      <PlatformWorkbenchRouteExtensionProvider>
        <Probe />
      </PlatformWorkbenchRouteExtensionProvider>
    </WorkbenchRouteProvider>
  )
}

afterEach(cleanup)

describe("PlatformWorkbenchRouteExtensionProvider", () => {
  it("records route params and restores them on back", () => {
    const view = renderWithExtension()
    expect(view.getByTestId("route").textContent).toBe("conversations")

    fireEvent.click(view.getByText("open task"))
    expect(view.getByTestId("route").textContent).toBe("task-detail")
    expect(view.getByTestId("params").textContent).toBe(
      JSON.stringify({ id: 5, projectId: 2 })
    )
    expect(view.getByTestId("from").textContent).toBe("project-detail")
    expect(view.getByTestId("fromParams").textContent).toBe(
      JSON.stringify({ projectId: 2 })
    )

    fireEvent.click(view.getByText("back"))
    expect(view.getByTestId("route").textContent).toBe("project-detail")
    expect(view.getByTestId("params").textContent).toBe(
      JSON.stringify({ projectId: 2 })
    )
    expect(view.getByTestId("from").textContent).toBe("null")
    expect(view.getByTestId("fromParams").textContent).toBe("{}")
  })

  it("clears extension params when upstream navigates on its own", () => {
    const view = renderWithExtension()
    fireEvent.click(view.getByText("open task"))
    expect(view.getByTestId("params").textContent).not.toBe("{}")

    fireEvent.click(view.getByText("external"))
    expect(view.getByTestId("route").textContent).toBe("automations")
    expect(view.getByTestId("params").textContent).toBe("{}")
    expect(view.getByTestId("from").textContent).toBe("null")
    expect(view.getByTestId("fromParams").textContent).toBe("{}")
  })

  it("works without the extension provider (unit-test fallback)", () => {
    const view = render(
      <WorkbenchRouteProvider>
        <Probe />
      </WorkbenchRouteProvider>
    )
    fireEvent.click(view.getByText("open task"))
    expect(view.getByTestId("route").textContent).toBe("task-detail")
    expect(view.getByTestId("params").textContent).toBe(
      JSON.stringify({ id: 5, projectId: 2 })
    )
    fireEvent.click(view.getByText("back"))
    expect(view.getByTestId("route").textContent).toBe("project-detail")
    expect(view.getByTestId("params").textContent).toBe(
      JSON.stringify({ projectId: 2 })
    )
  })
})
