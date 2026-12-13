import { use, useEffect } from "react"

import { isAppError } from "@/lib/errors"

import { AuthContext } from "./auth-context"

/** Whether the API refused the latest read: the person's access may have changed. */
export function refusedRead(error: Error | null) {
  return (
    isAppError(error) &&
    (error.kind === "forbidden" || error.kind === "not-found")
  )
}

/**
 * Checks the API session again while `due`, on each answer of the read that found it due,
 * even one equal to the last or a failed read (`answeredAt`, `failedAt`: the read's
 * `dataUpdatedAt` and `errorUpdatedAt`), so a check that failed is retried by the next
 * read (STY-113 D15). Nothing to check in Sheets mode.
 */
export function useSessionCheck(
  due: boolean,
  answeredAt: number,
  failedAt: number,
) {
  const client = use(AuthContext)
  const refreshSession =
    client?.mode === "api" ? client.refreshSession : undefined
  useEffect(() => {
    if (due) void refreshSession?.()
  }, [due, answeredAt, failedAt, refreshSession])
}
