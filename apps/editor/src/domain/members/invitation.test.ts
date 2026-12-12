import { describe, expect, it } from "vitest"

import { invitationEmail } from "./invitation"

describe("invitationEmail", () => {
  it.each([
    ["  A.B+1@WALES.NHS.UK ", ["wales.nhs.uk"], "a.b+1@wales.nhs.uk"],
    ["a@sub.wales.nhs.uk", ["wales.nhs.uk"], "domain"],
    ["a@nhs.uk", ["wales.nhs.uk", "nhs.uk"], "a@nhs.uk"],
    ["a@sub.org.example", ["*.example"], "a@sub.org.example"],
    ["a@org.example.net", ["*.example"], "domain"],
    ["a@org.notexample", ["*.example"], "domain"],
    ["a@org.test", [], "a@org.test"],
    ["a@b@org.example", ["*.example"], "invalid"],
    ["K@org.example", [], "invalid"],
    ["a@órg.example", [], "invalid"],
    ["a..b@org.example", [], "invalid"],
    ["a@.example", ["*.example"], "invalid"],
    ["@org.example", [], "invalid"],
    ["a b@org.example", [], "invalid"],
    ["a@org-.example", [], "invalid"],
    ["a@localhost", [], "invalid"],
    ["", [], "invalid"],
    ["a".repeat(65) + "@org.test", [], "invalid"],
    ["a@" + "b".repeat(64) + ".test", [], "invalid"],
    ["a@" + "org.".repeat(63) + "test", [], "invalid"],
  ] as const)("checks %j against %j", (raw, domains, expected) => {
    expect(invitationEmail(raw, domains)).toEqual(
      expected === "invalid" || expected === "domain"
        ? { error: expected }
        : { email: expected },
    )
  })
})
