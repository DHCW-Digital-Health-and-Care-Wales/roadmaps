/**
 * Where a tab goes back to once it is signed in: a path inside the editor, given to the
 * API at sign-in and read back from the callback's `returnTo` (STY-109 D7, D14). Both are
 * untrusted (any link can carry a `returnTo`), so both pass `safeReturnPath`, and the tab
 * goes there only through an in-app hash-router redirect, never an external URL.
 */

/** The page a sign-in opened in a new tab lands on (STY-109 D11). */
export const SIGNED_IN_PATH = "/auth/signed-in"

/** Where a refused or missing return path falls back to. */
const HOME_PATH = "/"

/** The API's limit on a return path (`STY-106` D9). */
const MAX_LENGTH = 512

/**
 * Whitespace, control and invisible format characters, as the API refuses them
 * (`STY-106` D9).
 */
const UNSAFE_CHARACTER = /[\s\p{Cc}\p{Cf}]/u

/**
 * Pages a sign-in must never return to: sign-in itself, which would start it again, and
 * an invitation's, which has lost its token by then (STY-112 D9).
 */
const REFUSED_PATHNAMES = new Set([
  "/sign-in",
  "/auth/callback",
  "/invitations/accept",
])

/**
 * `raw` as a path the tab may go back to: its pathname, if `raw` is a relative path of
 * the API's grammar (`STY-106` D9) that names no sign-in page; otherwise `/`. A query is
 * dropped, so a secret in one never travels with the sign-in.
 */
export function safeReturnPath(raw: unknown): string {
  if (
    typeof raw !== "string" ||
    raw.length > MAX_LENGTH ||
    !raw.startsWith("/") ||
    raw.startsWith("//") ||
    raw.includes("\\") ||
    raw.includes("#") ||
    UNSAFE_CHARACTER.test(raw)
  ) {
    return HOME_PATH
  }
  const pathname = raw.split("?", 1)[0] ?? HOME_PATH
  // In any case, with or without trailing slashes, as the router matches a path.
  const normalised = pathname.replace(/\/+$/, "").toLowerCase()
  return REFUSED_PATHNAMES.has(normalised) ? HOME_PATH : pathname
}

/** Where a sign-in from `location` should return: its pathname alone (D14). */
export function returnPathOf(location: { readonly pathname: string }): string {
  return safeReturnPath(location.pathname)
}
