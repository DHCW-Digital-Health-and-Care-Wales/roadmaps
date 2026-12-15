import { isAppError } from "@/lib/errors"

import { getAuthContext } from "./auth-context.svelte.ts"

/** Whether the API refused the latest read: the person's access may have changed. */
export function refusedRead(error: Error | null): boolean {
  return (
    isAppError(error) &&
    (error.kind === "forbidden" || error.kind === "not-found")
  )
}

export interface SessionCheckInput {
  readonly due: boolean
  readonly answeredAt: number
  readonly failedAt: number
}

/**
 * Checks the API session again while `due`, on each answer of the read that found it due,
 * even one equal to the last or a failed read (`answeredAt`, `failedAt`: the read's
 * `dataUpdatedAt` and `errorUpdatedAt`), so a check that failed is retried by the next
 * read (STY-113 D15). Nothing to check in Sheets mode.
 */
export function useSessionCheck(getInput: () => SessionCheckInput): void {
  const client = getAuthContext()
  const refreshSession =
    client?.mode === "api" ? client.refreshSession : undefined
  // Derive each primitive separately so Svelte's `$derived` equality skips unrelated
  // TanStack Query observer notifications (such as `isFetching` toggling mid-refetch).
  const due = $derived(getInput().due)
  const answeredAt = $derived(getInput().answeredAt)
  const failedAt = $derived(getInput().failedAt)
  $effect(() => {
    if (due && Number.isFinite(answeredAt) && Number.isFinite(failedAt)) {
      void refreshSession?.()
    }
  })
}
