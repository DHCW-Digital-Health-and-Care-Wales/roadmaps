import { describe, expect, it } from "vitest"

import { createI18n } from "@/i18n"

import { countRoles, roleCountsText } from "./role-counts"
import { createTestMember, ROLES } from "./testing/test-members"

const AUDITOR = {
  id: "a1b2c3d4-0000-4000-8000-000000000021",
  name: "Auditor",
  systemKey: null,
}
const ANALYST = {
  id: "a1b2c3d4-0000-4000-8000-000000000022",
  name: " analyst",
  systemKey: null,
}

const MEMBERS = [
  createTestMember("Aled", { role: AUDITOR }),
  createTestMember("Bethan", { role: ROLES.viewer }),
  createTestMember("Carys", { role: ROLES.productLead }),
  createTestMember("Dai", { role: ROLES.admin }),
  createTestMember("Elin", { role: ANALYST }),
  createTestMember("Ffion", { role: ROLES.productLead }),
  createTestMember("Gareth", { role: ROLES.admin }),
]

describe("countRoles (STY-178)", () => {
  it("counts each role held, the shipped ones first in their order, then the rest by name", () => {
    expect(countRoles(MEMBERS)).toEqual([
      { role: ROLES.admin, count: 2 },
      { role: ROLES.productLead, count: 2 },
      { role: ROLES.viewer, count: 1 },
      { role: ANALYST, count: 1 },
      { role: AUDITOR, count: 1 },
    ])
  })

  it("counts no role nobody holds", () => {
    expect(countRoles([createTestMember("Carys")])).toEqual([
      { role: ROLES.productLead, count: 1 },
    ])
  })
})

describe("roleCountsText (STY-178)", () => {
  it.each([
    ["en", "2 Admins, 2 Product leads, 1 Viewer, analyst: 1, Auditor: 1"],
    [
      "cy",
      "2 Weinyddwr, 2 Arweinydd cynnyrch, 1 Gwyliwr, analyst: 1, Auditor: 1",
    ],
  ] as const)("says how many hold each role, in %s", (language, text) => {
    const { t } = createI18n({ language })

    expect(roleCountsText(countRoles(MEMBERS), t)).toBe(text)
  })
})
