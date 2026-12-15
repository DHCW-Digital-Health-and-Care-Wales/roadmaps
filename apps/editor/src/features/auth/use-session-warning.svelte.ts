import { useAuth } from "./use-auth.svelte.ts"

/**
 * Which warning a session gets: Sheets' (renewed by Google's popup), API mode's idle
 * limit (extended in place), or API mode's 10-hour limit, which only a new sign-in moves
 * (STY-109 D6, Design 4A).
 */
export type WarningKind = "sheets" | "idle" | "limit"

/** How long before the session's end the warning opens (STY-017 D4). */
const SESSION_WARNING_MS = 2 * 60_000

export interface SessionWarning {
  /** Whether the warning is showing. */
  readonly open: boolean
  /** Whole seconds left in the session, rounded up; 0 when not connected. */
  readonly secondsLeft: number
  /** Closes the warning for the rest of this session (a renewed one warns again). */
  readonly close: () => void
}

/**
 * The warning before a connected session ends: open from {@link SESSION_WARNING_MS}
 * before its `expiresAt` until it ends, unless closed. A renewal moves `expiresAt`, so
 * the renewed session gets its own warning.
 */
export function useSessionWarning(): SessionWarning {
  const auth = useAuth()
  const expiresAt = $derived(
    auth.state.status === "connected" ? auth.state.expiresAt : null,
  )
  const clock = useSessionClock(() => expiresAt)
  let closedFor = $state<number | null>(null)
  // Remember which session the open warning belongs to, so calling `close()` after a
  // synchronous `connect()` renewal closes only the expiring session, not the new one.
  let shownFor: number | null = null

  const msLeft = $derived(
    expiresAt === null ? 0 : Math.max(0, expiresAt - clock.current),
  )
  const open = $derived(
    expiresAt !== null &&
      expiresAt !== closedFor &&
      msLeft > 0 &&
      msLeft <= SESSION_WARNING_MS,
  )
  const secondsLeft = $derived(Math.ceil(msLeft / 1000))

  $effect.pre(() => {
    shownFor = open ? expiresAt : null
  })

  function close(): void {
    closedFor = shownFor ?? expiresAt
  }

  return {
    get open() {
      return open
    },
    get secondsLeft() {
      return secondsLeft
    },
    close,
  }
}

/**
 * The current time, as often as the warning needs it: when it opens, then each second
 * until the session ends. Timers are held back in background tabs and while the device
 * sleeps, so coming back to the tab reads the clock again.
 */
function useSessionClock(getExpiresAt: () => number | null): {
  readonly current: number
} {
  let now = $state(Date.now())

  $effect(() => {
    const expiresAt = getExpiresAt()
    if (expiresAt === null) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const schedule = (delay: number) => {
      clearTimeout(timer)
      timer = setTimeout(tick, delay)
    }
    const tick = () => {
      const current = Date.now()
      now = current
      const opensAt = expiresAt - SESSION_WARNING_MS
      if (current < opensAt) schedule(opensAt - current)
      // On the second boundary of the time left, so the countdown never skips one.
      else if (current < expiresAt)
        schedule((expiresAt - current) % 1000 || 1000)
    }
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") tick()
    }

    // A new session (or a renewal) reads the clock straight away.
    schedule(0)
    document.addEventListener("visibilitychange", onVisibilityChange)
    return () => {
      clearTimeout(timer)
      document.removeEventListener("visibilitychange", onVisibilityChange)
    }
  })

  return {
    get current() {
      return now
    },
  }
}
