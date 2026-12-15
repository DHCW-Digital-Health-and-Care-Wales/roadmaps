import { render, screen } from "@testing-library/svelte"
import userEvent from "@testing-library/user-event"
import { flushSync } from "svelte"
import { describe, expect, it, vi } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import { setMockPage } from "@/test/kit-mocks.svelte.ts"

import {
  setDisconnectQuestion,
  setDisconnectRequest,
  useDisconnectQuestion,
  useRequestDisconnect,
} from "./disconnect-request.svelte.ts"
import {
  setReconnectDialogContext,
  type ReconnectRequest,
} from "./reconnect-dialog-context.svelte.ts"
import { useSessionAction } from "./session-action.svelte.ts"
import AuthProbe from "./testing/auth-probe.svelte"
import AuthTestHost from "./testing/auth-test-host.svelte"
import { createFakeAuthClient } from "./testing/fake-auth-client"
import { useApiAuth, useSignInProviders } from "./use-api-auth.svelte.ts"
import { useAuth, type UseAuthResult } from "./use-auth.svelte.ts"
import { useReconnectDialog } from "./use-reconnect-dialog.svelte.ts"
import { useShell } from "./use-shell.svelte.ts"

function renderProbe(client = createFakeAuthClient()) {
  return render(AuthTestHost, {
    client,
    component: AuthProbe,
    componentProps: {
      connectLabel: "Connect",
      disconnectLabel: "Disconnect",
    },
  })
}

describe("AuthProvider and useAuth", () => {
  it("renders the client's state and follows its changes", () => {
    const client = createFakeAuthClient({ status: "initializing" })
    renderProbe(client)

    expect(screen.getByRole("status")).toHaveTextContent("initializing")

    client.setState({ status: "expired" })
    flushSync()

    expect(screen.getByRole("status")).toHaveTextContent("expired")
  })

  it("invokes the client's actions", async () => {
    const user = userEvent.setup()
    const client = createFakeAuthClient()
    renderProbe(client)

    await user.click(screen.getByRole("button", { name: "Connect" }))
    expect(client.connect).toHaveBeenCalledOnce()
    expect(screen.getByRole("status")).toHaveTextContent("connected")

    await user.click(screen.getByRole("button", { name: "Disconnect" }))
    expect(client.disconnect).toHaveBeenCalledOnce()
    expect(screen.getByRole("status")).toHaveTextContent("ready")
  })

  it("keeps stable action references while state updates reactively", () => {
    const client = createFakeAuthClient()
    let captured: UseAuthResult | undefined
    render(AuthTestHost, {
      client,
      run: () => {
        captured = useAuth()
      },
    })
    if (!captured) throw new Error("Expected useAuth result")
    const { connect, disconnect, reportUnauthenticated } = captured

    client.reportUnauthenticated()
    client.connect()
    flushSync()

    expect(captured.state.status).toBe("connected")
    expect(captured.connect).toBe(connect)
    expect(captured.disconnect).toBe(disconnect)
    expect(captured.reportUnauthenticated).toBe(reportUnauthenticated)
  })

  it("throws outside provideAuth", () => {
    expect(() =>
      render(AuthTestHost, {
        run: () => {
          useAuth()
        },
      }),
    ).toThrow(/provideAuth/)
  })
})

describe("useApiAuth and useSignInProviders", () => {
  it("returns the API client and reactive providers in API mode, and throws in Sheets mode", () => {
    const apiClient = createFakeAuthClient({ status: "ready" }, { mode: "api" })
    let resolvedClient: ReturnType<typeof useApiAuth> | undefined
    let providers: ReturnType<typeof useSignInProviders> | undefined
    render(AuthTestHost, {
      client: apiClient,
      run: () => {
        resolvedClient = useApiAuth()
        providers = useSignInProviders()
      },
    })

    expect(resolvedClient).toBe(apiClient)
    expect(providers?.current.status).toBe("loaded")

    const sheetsClient = createFakeAuthClient({ status: "ready" })
    expect(() =>
      render(AuthTestHost, {
        client: sheetsClient,
        run: () => {
          useApiAuth()
        },
      }),
    ).toThrow(/API mode.*provideAuth/)
  })
})

describe("disconnect-request contexts", () => {
  it("falls back to auth.disconnect without a provider, and uses the provided handler when set", () => {
    const client = createFakeAuthClient()
    let requestDisconnect: (() => void) | undefined
    render(AuthTestHost, {
      client,
      run: () => {
        requestDisconnect = useRequestDisconnect()
      },
    })
    requestDisconnect?.()
    expect(client.disconnect).toHaveBeenCalledOnce()

    const custom = vi.fn()
    let customDisconnect: (() => void) | undefined
    let questionOpen = false
    let question: ReturnType<typeof useDisconnectQuestion> | undefined
    render(AuthTestHost, {
      client,
      run: () => {
        setDisconnectRequest(custom)
        setDisconnectQuestion({
          get open() {
            return questionOpen
          },
          onKeep: vi.fn(),
          onDiscard: vi.fn(),
          onCancel: vi.fn(),
        })
        customDisconnect = useRequestDisconnect()
        question = useDisconnectQuestion()
      },
    })
    customDisconnect?.()
    expect(custom).toHaveBeenCalledOnce()
    expect(question?.open).toBe(false)
    questionOpen = true
    expect(question?.open).toBe(true)
  })
})

describe("useSessionAction and useReconnectDialog", () => {
  it("runs immediately when connected, asks to reconnect when expired, and skips carryOn after unmount", () => {
    const client = createFakeAuthClient({ status: "expired" })
    const action = vi.fn()
    const requests: ReconnectRequest[] = []
    let wrapped: ((from: HTMLElement | null) => void) | undefined
    let dialogOpener: ReturnType<typeof useReconnectDialog> | undefined
    const rendered = render(AuthTestHost, {
      client,
      run: () => {
        setReconnectDialogContext((request) => {
          requests.push(request)
        })
        dialogOpener = useReconnectDialog()
        wrapped = useSessionAction(action)
      },
    })

    expect(dialogOpener).toBeDefined()
    const trigger = document.createElement("button")
    wrapped?.(trigger)
    expect(action).not.toHaveBeenCalled()
    expect(requests).toHaveLength(1)
    expect(requests[0]?.from).toBe(trigger)

    requests[0]?.carryOn()
    expect(action).toHaveBeenCalledTimes(1)

    client.connect()
    flushSync()
    wrapped?.(trigger)
    expect(action).toHaveBeenCalledTimes(2)
    expect(requests).toHaveLength(1)

    client.setState({ status: "expired" })
    flushSync()
    wrapped?.(trigger)
    expect(requests).toHaveLength(2)

    rendered.unmount()
    requests[1]?.carryOn()
    expect(action).toHaveBeenCalledTimes(2)
  })
})

describe("useShell", () => {
  it("selects workspace in Sheets mode, gate for gate routes or zero tenants, and workspace for members", () => {
    const sheets = createFakeAuthClient({ status: "ready" })
    let sheetsShell: ReturnType<typeof useShell> | undefined
    render(AuthTestHost, {
      client: sheets,
      run: () => {
        sheetsShell = useShell()
      },
    })
    expect(sheetsShell?.current).toBe("workspace")

    const session = createTestApiSession()
    const api = createFakeAuthClient(apiConnected(session), { mode: "api" })
    let apiShell: ReturnType<typeof useShell> | undefined
    render(AuthTestHost, {
      client: api,
      run: () => {
        apiShell = useShell()
      },
    })
    expect(apiShell?.current).toBe("workspace")

    setMockPage({ data: { shell: "gate" } })
    flushSync()
    expect(apiShell?.current).toBe("gate")

    setMockPage({ data: {} })
    api.setState(apiConnected(createTestApiSession({ memberships: [] })))
    flushSync()
    expect(apiShell?.current).toBe("gate")

    api.setState({ status: "expired", session })
    flushSync()
    expect(apiShell?.current).toBe("workspace")

    api.setState({ status: "error", error: "session-check-failed" })
    flushSync()
    expect(apiShell?.current).toBe("gate")
  })
})
