import { describe, expect, it, vi } from "vitest"

import {
  canonicalInvitationAddress,
  createInvitationTokenStore,
  invitationLink,
  takeInvitationToken,
} from "./invitation-token"

describe("takeInvitationToken (STY-112 D5, D15)", () => {
  it.each([
    ["/invitations/accept?token=abc", "abc", "/invitations/accept"],
    ["/invitations/accept/?token=abc", "abc", "/invitations/accept/"],
    ["/invitations/accept//?token=secret", "secret", "/invitations/accept//"],
    ["//invitations/accept?token=secret", "secret", "//invitations/accept"],
    ["/Invitations/Accept?token=abc", "abc", "/Invitations/Accept"],
    ["/Invitations/%61ccept?token=secret", "secret", "/Invitations/%61ccept"],
    ["/invitations/accept?token=", "", "/invitations/accept"],
    ["/invitations/accept?token=a%2Bb%20c", "a+b c", "/invitations/accept"],
    [
      "/invitations/accept?lang=cy&token=abc&x=1",
      "abc",
      "/invitations/accept?lang=cy&x=1",
    ],
  ])("takes the token from %j", (address, token, rest) => {
    expect(takeInvitationToken(address)).toEqual({ token, rest })
  })

  it.each([
    "/invitations/accept",
    "/invitations/accept?other=1",
    "/sign-in?token=abc",
    "/dhcw/families?token=abc",
    "/invitations/accepted?token=abc",
    "/invitations/%ZZ?token=secret",
    "/invitations/accept%ZZ?token=secret",
    "",
  ])("takes nothing from %j", (address) => {
    expect(takeInvitationToken(address)).toBeNull()
  })

  it.each([
    ["/invitations/accept", "/invitations/accept"],
    ["/invitations/accept/", "/invitations/accept"],
    ["/invitations/accept//", "/invitations/accept"],
    ["//invitations/accept", "/invitations/accept"],
    ["/Invitations/Accept", "/invitations/accept"],
    ["/Invitations/%61ccept", "/invitations/accept"],
    ["/Invitations/Accept/?lang=cy&x=1", "/invitations/accept?lang=cy&x=1"],
    ["//Invitations/%61ccept//?lang=cy&x=1", "/invitations/accept?lang=cy&x=1"],
    ["/invitations/accept?", "/invitations/accept"],
  ])("canonicalises stripped address %j to %j", (rest, expected) => {
    expect(canonicalInvitationAddress(rest)).toBe(expected)
  })
})

describe("createInvitationTokenStore (STY-112 D15)", () => {
  it("holds no token at first", () => {
    const store = createInvitationTokenStore()

    expect(store.getSnapshot().status).toBe("absent")
    expect(store.read()).toBeNull()
  })

  it("keeps the token out of its snapshot, and moves to a new sequence with each one held", () => {
    const store = createInvitationTokenStore()
    const listener = vi.fn()
    store.subscribe(listener)

    store.hold("first")
    const first = store.getSnapshot()
    store.hold("second")
    const second = store.getSnapshot()

    expect(first.status).toBe("held")
    expect(second.status).toBe("held")
    expect(second.seq).not.toBe(first.seq)
    expect(JSON.stringify(second)).not.toContain("second")
    expect(store.read()).toBe("second")
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it("forgets a token spent on an unusable invitation, saying so", () => {
    const store = createInvitationTokenStore()
    store.hold("spent")

    store.spend()

    expect(store.getSnapshot().status).toBe("spent")
    expect(store.read()).toBeNull()
  })

  it("forgets everything once cleared", () => {
    const store = createInvitationTokenStore()
    store.hold("gone")
    store.spend()

    store.clear()

    expect(store.getSnapshot().status).toBe("absent")
    expect(store.read()).toBeNull()
  })
})

it("shares a token only in the fragment under the editor's base path", () => {
  const token = "a+b %&=?"
  const link = new URL(
    invitationLink(
      new URL("https://example.test/editor/?q=x#/dhcw/members"),
      token,
    ),
  )
  expect(link.origin + link.pathname + link.search).toBe(
    "https://example.test/editor/",
  )
  expect(takeInvitationToken(link.hash.slice(1))).toEqual({
    token,
    rest: "/invitations/accept",
  })
})
