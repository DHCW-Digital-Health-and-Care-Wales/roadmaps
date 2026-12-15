import { createSubscriber } from "svelte/reactivity"

import type { ExternalStore } from "./external-store"

/** The read-only view of an `ExternalStore<T>` (e.g. `AuthClient`, `HeldState`, `InvitationTokenStore`). */
export type ReadableExternalStore<T> = Pick<
  ExternalStore<T>,
  "subscribe" | "getSnapshot"
>

/** A reactive view exposing an external store's latest snapshot via `.current`. */
export interface ReactiveSnapshot<T> {
  readonly current: T
}

/**
 * Bridges an `ExternalStore<T>` (or a `(subscribe, getSnapshot)` pair) into Svelte 5
 * reactivity via `createSubscriber`. Reading `.current` inside a rune (`$derived`,
 * `$effect`, template) subscribes lazily and unsubscribes once nothing reads it; updates
 * flush synchronously with `flushSync`.
 */
export function fromExternalStore<T>(
  store: ReadableExternalStore<T>,
): ReactiveSnapshot<T>
export function fromExternalStore<T>(
  subscribe: (listener: () => void) => () => void,
  getSnapshot: () => T,
): ReactiveSnapshot<T>
export function fromExternalStore<T>(
  storeOrSubscribe:
    ReadableExternalStore<T> | ((listener: () => void) => () => void),
  getSnapshot?: () => T,
): ReactiveSnapshot<T> {
  let subscribeFn: (listener: () => void) => () => void
  let readSnapshot: () => T

  if (typeof storeOrSubscribe === "function") {
    if (getSnapshot === undefined) {
      throw new TypeError(
        "fromExternalStore(subscribe, getSnapshot) requires getSnapshot",
      )
    }
    subscribeFn = storeOrSubscribe
    readSnapshot = getSnapshot
  } else {
    subscribeFn = storeOrSubscribe.subscribe
    readSnapshot = storeOrSubscribe.getSnapshot
  }

  const subscribe = createSubscriber((update) => subscribeFn(update))

  return {
    get current() {
      subscribe()
      return readSnapshot()
    },
  }
}
