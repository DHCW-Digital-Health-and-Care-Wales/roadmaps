import type { OidcProviderId } from "@roadmaps/api-types"

import { AppError } from "@/lib/errors"

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"])

/**
 * The provider's sign-in address, if the editor may leave for it: https, or loopback
 * http for the local mock provider, and never one with credentials (D14). Otherwise
 * throws `invalid-response`.
 */
export function safeAuthorizationUrl(
  value: string,
  provider: OidcProviderId,
): string {
  const url = URL.canParse(value) ? new URL(value) : undefined
  const allowed =
    url?.username === "" &&
    url.password === "" &&
    (url.protocol === "https:" ||
      (provider === "local_mock" &&
        url.protocol === "http:" &&
        LOOPBACK_HOSTS.has(url.hostname)))
  if (!allowed) {
    throw new AppError("invalid-response", {
      message: "The sign-in address is not one the editor may leave for",
    })
  }
  // What was checked, as the browser will read it.
  return url.href
}
