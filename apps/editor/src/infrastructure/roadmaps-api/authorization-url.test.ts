import type { OidcProviderId } from "@roadmaps/api-types"
import { describe, expect, it } from "vitest"

import { AppError } from "@/lib/errors"

import { safeAuthorizationUrl } from "./authorization-url"

describe("safeAuthorizationUrl (D14)", () => {
  it.each<[string, OidcProviderId, string]>([
    [
      "Google's https address",
      "google",
      "https://accounts.google.com/o/oauth2/v2/auth?x=1",
    ],
    [
      "a loopback http address for the mock",
      "local_mock",
      "http://localhost:8010/authorize",
    ],
    [
      "an IPv6 loopback http address for the mock",
      "local_mock",
      "http://[::1]:8010/authorize",
    ],
  ])("follows %s (%s)", (_name, provider, address) => {
    expect(safeAuthorizationUrl(address, provider)).toBe(new URL(address).href)
  })

  it("follows an address as the browser reads it, not as it was written", () => {
    expect(
      safeAuthorizationUrl("https:accounts.google.com/auth", "google"),
    ).toBe("https://accounts.google.com/auth")
  })

  it.each<[string, OidcProviderId, string]>([
    ["an http address for Google", "google", "http://accounts.google.com/auth"],
    [
      "a non-loopback http address for the mock",
      "local_mock",
      "http://mock.example.test/authorize",
    ],
    ["a javascript: address", "local_mock", "javascript:alert(1)"],
    [
      "an address with credentials",
      "google",
      "https://user:pw@accounts.google.com/auth",
    ],
    ["no address", "google", "not a url"],
  ])("refuses %s (%s)", (_name, provider, address) => {
    expect(() => safeAuthorizationUrl(address, provider)).toThrow(AppError)
  })
})
