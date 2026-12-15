import { createExternalStore } from "@/lib/external-store"

/**
 * An invitation link's single-use token (ADR-018 §Getting in, STY-112 D5, D15): it
 * arrives in the URL fragment, `/#/invitations/accept?token=<token>`, and is taken into
 * memory and out of the address as soon as the editor reads it — before the router parses
 * the address on first load (`initBrowserRuntime`), on an in-app hash change
 * (`RootLayout`), and in the route's SvelteKit `load` (`invitationGate`). Nothing else
 * ever holds it: no URL, router state, query key, cache, storage or log.
 */

/** The invitation route's path. */
export const INVITATION_PATH = "/invitations/accept"

/**
 * Rewrites a stripped invitation address (`taken.rest`, possibly mixed-case,
 * percent-encoded, or with repeated or trailing slashes) to the canonical
 * `/invitations/accept` route while preserving any remaining query string.
 */
export function canonicalInvitationAddress(rest: string): string {
  const queryAt = rest.indexOf("?")
  const query = queryAt === -1 ? "" : rest.slice(queryAt + 1)
  return query === "" ? INVITATION_PATH : `${INVITATION_PATH}?${query}`
}

/** Share the editor's base path, never its current query or route. */
export function invitationLink(
  { origin, pathname }: Pick<Location, "origin" | "pathname">,
  token: string,
): string {
  return `${origin}${pathname}#${INVITATION_PATH}?${new URLSearchParams({ token }).toString()}`
}

/** The token taken, and the address left without it. */
export interface TakenInvitationToken {
  readonly token: string
  /** The address, path and query, without the token. */
  readonly rest: string
}

function safeDecodePath(rawPath: string): string {
  try {
    return decodeURIComponent(rawPath)
  } catch {
    return rawPath
  }
}

function normaliseInvitationPath(rawPath: string): string {
  return safeDecodePath(rawPath)
    .replace(/\/+/g, "/")
    .replace(/\/+$/, "")
    .toLowerCase()
}

/**
 * The token a hash-history address (`/invitations/accept?token=…`, the fragment without
 * its `#`) carries, as `URLSearchParams` reads it, and the address without it; `null`
 * for any other route, or the invitation route with no `token`. Its path normalises
 * percent-encoding (ignoring malformed `%` sequences), repeated or trailing slashes and
 * letter case before matching `INVITATION_PATH`, so misspelt links are still stripped
 * before the router runs; any link that reaches the route directly is also stripped in
 * its SvelteKit `load` (`takeRoutedInvitationToken`). An empty token is still one taken:
 * it is no invitation's, and its page says so.
 */
export function takeInvitationToken(
  address: string,
): TakenInvitationToken | null {
  const rawPath = address.split("?", 1)[0] ?? ""
  if (normaliseInvitationPath(rawPath) !== INVITATION_PATH) return null
  return takeRoutedInvitationToken(address)
}

/**
 * The token in the query of an address already matched to the invitation route (by
 * `takeInvitationToken` or by SvelteKit's router in `invitationGate`), and the address
 * without it; `null` with no `token`.
 */
export function takeRoutedInvitationToken(
  address: string,
): TakenInvitationToken | null {
  const queryAt = address.indexOf("?")
  if (queryAt === -1) return null
  const path = address.slice(0, queryAt)
  const query = new URLSearchParams(address.slice(queryAt + 1))
  const token = query.get("token")
  if (token === null) return null
  query.delete("token")
  const rest = query.toString()
  return { token, rest: rest === "" ? path : `${path}?${rest}` }
}

/**
 * What the store says of its token, never the token itself: `absent` with none taken,
 * `held` with one to look up (each new one under a new `seq`, which keys its lookup), or
 * `spent` once accepting found its invitation unusable.
 */
interface InvitationTokenSnapshot {
  readonly status: "absent" | "held" | "spent"
  readonly seq: number
}

/** The token taken from an invitation link, in memory, for its route's page. */
export interface InvitationTokenStore {
  readonly getSnapshot: () => InvitationTokenSnapshot
  readonly subscribe: (listener: () => void) => () => void
  /** The raw token, read only where it is sent: `null` unless one is held. */
  readonly read: () => string | null
  /** Holds a token taken from a link, in place of any held before. */
  readonly hold: (token: string) => void
  /** Forgets the token held, as one accepting found unusable. */
  readonly spend: () => void
  /** Forgets everything, as the tab leaves the invitation route. */
  readonly clear: () => void
}

export function createInvitationTokenStore(): InvitationTokenStore {
  const store = createExternalStore<InvitationTokenSnapshot>({
    status: "absent",
    seq: 0,
  })
  let token: string | null = null
  let seq = 0

  function move(
    status: InvitationTokenSnapshot["status"],
    next: string | null,
  ) {
    token = next
    seq += 1
    store.setSnapshot({ status, seq })
  }

  return {
    getSnapshot: store.getSnapshot,
    subscribe: store.subscribe,
    read: () => token,
    hold(next) {
      move("held", next)
    },
    spend() {
      move("spent", null)
    },
    clear() {
      if (store.getSnapshot().status !== "absent") move("absent", null)
    },
  }
}
