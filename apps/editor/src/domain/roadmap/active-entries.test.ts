import { expect, it } from "vitest"

import { activeEntries } from "./active-entries"
import { RETIRED_CATEGORY, TEST_CATEGORIES } from "./testing/test-lists"

it("keeps every entry but the retired, in the list's order (STY-271 S1)", () => {
  const [first, ...rest] = TEST_CATEGORIES

  expect(
    activeEntries([RETIRED_CATEGORY, ...rest, ...(first ? [first] : [])]),
  ).toEqual([...rest, first])
})
