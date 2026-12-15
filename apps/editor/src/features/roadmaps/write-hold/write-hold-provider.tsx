import { type QueryClient, useQueryClient } from "@tanstack/react-query"
import { LoaderCircleIcon, RotateCwIcon, TriangleAlertIcon } from "lucide-react"
import {
  useEffect,
  useEffectEvent,
  useRef,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from "react"
import { useTranslation } from "react-i18next"

import {
  Alert,
  AlertContent,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert"
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { useReturnFocus } from "@/components/layout/use-return-focus"
import { Button } from "@/components/ui/button"
import { SignInAgainLink } from "@/features/auth/components/sign-in-again-link"
import { useAuth } from "@/features/auth/use-auth"
import { toAppError } from "@/lib/errors"

import { useFailureMessages } from "../failure-messages"
import {
  type RoadmapRepositoryFor,
  useRoadmapRepositoryFor,
} from "../roadmap-repository-context"
import { readNow } from "./read-back"
import { WriteHoldContext } from "./write-hold-context"
import type { WriteHold, WriteHoldStore } from "./write-hold-store"

export interface WriteHoldProviderProps {
  /** The app's one hold, made by the composition root (STY-109 D10). */
  store: WriteHoldStore
  children: ReactNode
}

/**
 * Holds the whole app after a write it couldn't read back (DEF-015): one dialog, which
 * nothing but a Refresh that reads closes, over every page, so nothing is done on what
 * was shown before the write.
 */
export function WriteHoldProvider({ store, children }: WriteHoldProviderProps) {
  const held = useSyncExternalStore(store.subscribe, store.getSnapshot)
  return (
    <WriteHoldContext value={store}>
      {children}
      <AlertDialog
        open={held !== null}
        onOpenChange={() => {
          // Escape does nothing: only a Refresh that reads ends the hold.
        }}
      >
        {held && <WriteHoldContent held={held} store={store} />}
      </AlertDialog>
    </WriteHoldContext>
  )
}

interface WriteHoldContentProps {
  held: WriteHold
  store: WriteHoldStore
}

/**
 * What was written, and Refresh, which ends the hold once every read it makes succeeds;
 * one that fails says so and leaves it open. Not connected, it offers Reconnect instead,
 * then refreshes once connected. Mounted afresh for each hold.
 */
function WriteHoldContent({ held, store }: WriteHoldContentProps) {
  const { t } = useTranslation()
  const failures = useFailureMessages()
  const queryClient = useQueryClient()
  // Above the router, and so above `RoadmapScopeContext`: each read held names its
  // tenant, whose repository and keys it reads through (STY-129 S3).
  const repositoryFor = useRoadmapRepositoryFor()
  const { mode, state, connect } = useAuth()
  const actionRef = useRef<HTMLButtonElement>(null)
  // API mode's Sign in again, once the session has ended (STY-109 D12), keeps focus as
  // the button does.
  const linkRef = useRef<HTMLAnchorElement>(null)
  const signsInAgain = mode === "api" && state.status !== "connected"
  const focusRef = signsInAgain ? linkRef : actionRef
  useReturnFocus()
  useKeepFocus(focusRef)
  // Swapping the button for the link drops focus with the button: it moves to the link.
  useEffect(() => {
    if (document.activeElement === document.body) {
      focusRef.current?.focus({ preventScroll: true })
    }
  }, [focusRef])

  const connected = state.status === "connected"
  const { request, refresh } = held
  const outcome = request.landed ? "landed" : "lost"
  const busy = connected
    ? refresh.status === "reading"
    : state.status === "connecting"

  const read = async () => {
    store.setRefresh({ status: "reading" })
    try {
      await readUntilReleased(store, queryClient, repositoryFor)
    } catch (error) {
      store.setRefresh({ status: "failed", error: toAppError(error).kind })
    }
  }
  const readOnConnect = useEffectEvent(() => {
    void read()
  })
  const wasConnectedRef = useRef(connected)
  useEffect(() => {
    if (connected && !wasConnectedRef.current) readOnConnect()
    wasConnectedRef.current = connected
  }, [connected])

  return (
    <AlertDialogContent initialFocus={focusRef} finalFocus={false}>
      <AlertDialogHeader>
        <AlertDialogTitle>
          {t(`roadmaps.hold.title.${outcome}.${request.write}`)}
        </AlertDialogTitle>
        <AlertDialogDescription>
          {t(`roadmaps.hold.description.${outcome}`)}
          {!connected && (
            <>
              {" "}
              {t(
                mode === "api"
                  ? "roadmaps.hold.signInAgain"
                  : "roadmaps.hold.reconnect",
              )}
            </>
          )}
        </AlertDialogDescription>
      </AlertDialogHeader>
      {connected && refresh.status === "failed" && (
        <Alert variant="warning">
          <TriangleAlertIcon aria-hidden="true" />
          <AlertContent>
            <AlertTitle>{t("roadmaps.refreshFailed")}</AlertTitle>
            <AlertDescription>
              {failures.load("roadmaps", refresh.error)}
            </AlertDescription>
          </AlertContent>
        </Alert>
      )}
      <AlertDialogFooter>
        {/* One button, relabelled, so focus stays on it as the session ends or resumes;
            in API mode, a sign-in in a new tab once it has ended (STY-109 D12). */}
        {signsInAgain ? (
          <SignInAgainLink ref={linkRef} />
        ) : (
          <Button
            ref={actionRef}
            disabled={busy}
            focusableWhenDisabled
            aria-busy={busy}
            onClick={
              connected
                ? () => {
                    void read()
                  }
                : // Synchronous inside the click, or the browser blocks the popup (ADR-003).
                  connect
            }
          >
            {busy ? (
              <LoaderCircleIcon
                data-icon="inline-start"
                aria-hidden="true"
                className="animate-spin"
              />
            ) : (
              connected && (
                <RotateCwIcon data-icon="inline-start" aria-hidden="true" />
              )
            )}
            {connected ? t("roadmaps.refresh") : t("auth.reconnect")}
          </Button>
        )}
      </AlertDialogFooter>
    </AlertDialogContent>
  )
}

/**
 * Brings focus back to `target` whenever the page behind moves it out of every dialog,
 * as a form the write closed does when it gives focus back to its opener. A dialog
 * opened over the hold, such as the session warning, keeps it.
 */
function useKeepFocus(target: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const keep = (event: FocusEvent) => {
      if (!(event.target instanceof Element)) return
      if (event.target.closest('[role="dialog"], [role="alertdialog"]')) return
      target.current?.focus({ preventScroll: true })
    }
    document.addEventListener("focusin", keep)
    return () => {
      document.removeEventListener("focusin", keep)
    }
  }, [target])
}

/**
 * Reads the held queries until the hold releases: a write held while one read is in
 * flight may have changed what it read, so the loop reads again until `release` clears.
 */
async function readUntilReleased(
  store: WriteHoldStore,
  queryClient: QueryClient,
  repositoryFor: RoadmapRepositoryFor,
): Promise<void> {
  for (
    let current = store.getSnapshot();
    current !== null;
    current = store.getSnapshot()
  ) {
    if (!(await readNow(queryClient, repositoryFor, current.reads))) {
      store.setRefresh({ status: "idle" })
      return
    }
    if (store.release(current.writes)) return
  }
}
