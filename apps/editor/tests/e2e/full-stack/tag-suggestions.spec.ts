import { openAddItemDialog } from "../fixtures/form-dialogs"
import { fieldOf, itemOf } from "../fixtures/item-locators"
import { saveDraft, typeTag } from "./fixtures/roadmap-journey"
import { addRoadmapAs, reloadRoadmap } from "./fixtures/roadmaps"
import { CARYS, DAFYDD, expect, test } from "./fixtures/test"

// A tag's round trip through the real API's list of the tenant's tags (STY-253 S1), each
// roadmap and the tag under names new to each attempt. Which tags are offered, and when
// they are read, the page tests hold.

test("a tag saved on one roadmap is suggested on another in the organisation, and added there (STY-253 S1)", async ({
  page,
  otherPage,
}) => {
  // Two roadmaps added, each with an item saved to its shared draft.
  test.slow()
  const { suffix } = await addRoadmapAs(page, CARYS, "Clinic Letters")
  const tag = `Letters ${suffix}`
  const first = await openAddItemDialog(page)
  await first.getByRole("textbox", { name: "Title" }).fill(`Post ${suffix}`)
  await first
    .getByRole("combobox", { name: "Horizon or section" })
    .selectOption({ label: "Now" })
  await first.getByRole("button", { name: "Add tags" }).click()
  await typeTag(first, tag)
  await first.getByRole("button", { name: "Add item", exact: true }).click()
  await expect(first).toBeHidden()
  await saveDraft(page)

  // A colleague, on a roadmap of their own, whose items have no tag yet.
  const { title } = await addRoadmapAs(otherPage, DAFYDD, "Clinic Texts")
  const item = `Reminders ${suffix}`
  const second = await openAddItemDialog(otherPage)
  await second.getByRole("textbox", { name: "Title" }).fill(item)
  await second
    .getByRole("combobox", { name: "Horizon or section" })
    .selectOption({ label: "Now" })
  await second.getByRole("button", { name: "Add tags" }).click()
  await second.getByRole("textbox", { name: "Add a tag" }).fill(suffix)
  await second
    .getByRole("list", { name: "Other tags in use" })
    .getByRole("button", { name: `Add ${tag}`, exact: true })
    .click()
  await second.getByRole("button", { name: "Add item", exact: true }).click()
  await expect(second).toBeHidden()
  await saveDraft(otherPage)

  await reloadRoadmap(otherPage, title)
  await expect(fieldOf(itemOf(otherPage, item), "Tags")).toHaveText(tag)
})
