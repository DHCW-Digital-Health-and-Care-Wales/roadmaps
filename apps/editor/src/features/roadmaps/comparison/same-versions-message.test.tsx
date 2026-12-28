import { expect, it } from "vitest"

import { renderWithI18n } from "@/test/render-with-i18n"

import { SameVersionsMessage } from "./same-versions-message"

it.each([
  {
    lastUpdated: { kind: "changed", from: "2027-03-03", to: "2027-03-18" },
    says: "Only the date the roadmap was last updated has changed, from 3 March 2027 to 18 March 2027.",
  },
  {
    lastUpdated: { kind: "added", to: "2027-03-18" },
    says: "Only the date the roadmap was last updated has been added: 18 March 2027.",
  },
  {
    lastUpdated: { kind: "removed", from: "2027-03-03" },
    says: "Only the date the roadmap was last updated has been removed: 3 March 2027.",
  },
] as const)("says that $says (STY-278 S6)", ({ lastUpdated, says }) => {
  const { container } = renderWithI18n(
    <SameVersionsMessage lastUpdated={lastUpdated} />,
  )
  expect(container).toHaveTextContent(says)
})
