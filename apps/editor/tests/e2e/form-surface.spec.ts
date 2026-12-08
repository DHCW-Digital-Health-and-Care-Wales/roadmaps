import type { Locator, Page } from "@playwright/test"

import { chooseFromAccountMenu, openAccountMenu } from "./fixtures/account-menu"
import {
  askToRemove,
  clickOutside,
  cornerClose,
  isInView,
  openAddRoadmapDialog,
} from "./fixtures/dialogs"
import {
  editItemButton,
  openAddItemDialog,
  openEditRoadmapDialog,
  openEditItemDialog,
} from "./fixtures/form-dialogs"
import { SESSION_WARNING_MS, sessionMs } from "./fixtures/fake-gis"
import { escapeFrom, tabTo } from "./fixtures/keyboard"
import { boxOf, boxesOf } from "./fixtures/layout"
import { LONGEST_TITLE } from "./fixtures/long-fields"
import { focusColours, indicatorOf, useDialog } from "./fixtures/look"
import { connect, expect, test } from "./fixtures/test"

/**
 * Where a form opens and what of it stays in view. The item and roadmap forms open along
 * the right of the screen, unless a Product Lead chose "Edit in a dialog" in the account
 * menu (STY-077, STY-083), and rise from the foot on a phone. Either keeps its title,
 * its close button and its buttons in view while its form scrolls (STY-076), where there
 * is room: a screen at least 640px wide and 500px tall; narrower or shorter it scrolls as
 * one piece. A click outside a form does nothing (STY-068). Geometry, so one run at each
 * size, in English and the light theme (CHO-014).
 */

const ITEM = "Card being explored"
const LAPTOP = { width: 1366, height: 768 }
const PHONE = { width: 390, height: 844 }
const LANDSCAPE = { width: 844, height: 390 }

async function openProductA(page: Page) {
  await page.goto("./#/roadmaps/producta")
  await connect(page)
  await expect(
    page.getByRole("heading", { level: 3, name: ITEM }),
  ).toBeVisible()
}

/** The popup's box once it has opened, and the screen it sits on. */
async function panelBox(page: Page, dialog: Locator) {
  const box = await boxOf(dialog)
  const size = page.viewportSize()
  if (!size) throw new Error("No viewport")
  return { box, size }
}

/** Whether the dialog sits along the right edge, full height, 32rem wide. */
async function expectPanel(page: Page, dialog: Locator) {
  const { box, size } = await panelBox(page, dialog)
  expect(box.right).toBeCloseTo(size.width, 0)
  expect(box.y).toBeCloseTo(0, 0)
  expect(box.height).toBeCloseTo(size.height, 0)
  expect(box.width).toBeCloseTo(512, 0)
}

const slot = (dialog: Locator, name: string) =>
  dialog.locator(`[data-slot="${name}"]`)

/** Whether `inner`'s box lies wholly inside `outer`'s, on both axes. */
async function expectWithin(outer: Locator, inner: Locator): Promise<void> {
  const [outerBox, innerBox] = await boxesOf(outer, inner)
  expect(innerBox.x).toBeGreaterThanOrEqual(outerBox.x)
  expect(innerBox.right).toBeLessThanOrEqual(outerBox.right)
  expect(innerBox.y).toBeGreaterThanOrEqual(outerBox.y)
  expect(innerBox.bottom).toBeLessThanOrEqual(outerBox.bottom)
}

/** Whether `element` scrolls: its content taller than its box. */
function scrolls(locator: Locator): Promise<boolean> {
  return locator.evaluate(
    (element) => element.scrollHeight > element.clientHeight,
  )
}

test.describe("where a form opens, with reduced motion (STY-077, STY-083)", () => {
  test.use({ reducedMotion: "reduce" })

  test("the account menu offers the dialog, and the way back, and the choice survives a reload (S1, S2, S3, S4)", async ({
    page,
  }) => {
    await page.setViewportSize(LAPTOP)
    await openProductA(page)
    const panel = await openEditItemDialog(page, ITEM)
    await expectPanel(page, panel)
    await escapeFrom(panel)
    const menu = await openAccountMenu(page)
    await expect(
      menu.getByRole("menuitem", { name: "Edit in a side panel" }),
    ).toHaveCount(0)

    await menu.getByRole("menuitem", { name: "Edit in a dialog" }).click()

    await expect(menu).toBeHidden()
    await expect(
      page.getByRole("banner").getByRole("button", { name: "Account" }),
    ).toBeFocused()
    await page.reload()
    await connect(page)
    await expect(
      page.getByRole("heading", { level: 3, name: ITEM }),
    ).toBeVisible()
    const dialog = await openEditItemDialog(page, ITEM)
    const { box, size } = await panelBox(page, dialog)
    expect(box.right).toBeLessThan(size.width)
    expect(box.height).toBeLessThan(size.height)
    await escapeFrom(dialog)

    await chooseFromAccountMenu(page, "Edit in a side panel")

    await expectPanel(page, await openEditItemDialog(page, ITEM))
  })

  test("on a laptop, an item's form is a panel along the right with its title, close button and buttons in view while its fields scroll (S2, STY-076 S1)", async ({
    page,
  }) => {
    await page.setViewportSize(LAPTOP)
    await openProductA(page)

    const dialog = await openEditItemDialog(page, ITEM)

    await expectPanel(page, dialog)
    const body = slot(dialog, "dialog-body")
    expect(await scrolls(body)).toBe(true)
    const parts = [
      dialog.getByRole("heading", { name: "Edit this item" }),
      cornerClose(dialog),
      dialog.getByRole("button", { name: "Done" }),
      dialog.getByRole("button", { name: "Cancel" }),
    ]
    for (const part of parts) expect(await isInView(page, part)).toBe(true)
    await body.evaluate((e) => {
      e.scrollTop = e.scrollHeight
    })
    for (const part of parts) expect(await isInView(page, part)).toBe(true)
    expect(await body.evaluate((element) => element.scrollTop > 0)).toBe(true)
    // Neither pinned part is squeezed by the form: nothing of them is out of reach.
    for (const part of ["dialog-header", "dialog-footer"]) {
      expect(await scrolls(slot(dialog, part))).toBe(false)
    }
    // A hairline sets the header and the footer apart.
    await expect(slot(dialog, "dialog-header")).toHaveCSS(
      "border-bottom-width",
      "1px",
    )
    await expect(slot(dialog, "dialog-footer")).toHaveCSS(
      "border-top-width",
      "1px",
    )
    // The rest of the page is dimmed beside it.
    const overlay = page.locator('[data-slot="dialog-overlay"]')
    await expect(overlay).toBeVisible()
    expect(
      await overlay.evaluate((e) => getComputedStyle(e).backgroundColor),
    ).not.toBe("rgba(0, 0, 0, 0)")
  })

  test("on a tall screen, a form that fits still has its buttons at the panel's foot (S2)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1366, height: 1300 })

    const dialog = await openAddRoadmapDialog(page)

    await expectPanel(page, dialog)
    const [footer, panel] = await boxesOf(slot(dialog, "dialog-footer"), dialog)
    expect(footer.bottom).toBeCloseTo(panel.bottom, 0)
  })

  test("on a laptop, every form dialog is a panel, and a question is still centred, its content's height with no scrollbar (S3, STY-076 S2)", async ({
    page,
  }) => {
    await page.setViewportSize(LAPTOP)
    await openProductA(page)

    const adding = await openAddItemDialog(page)
    await expectPanel(page, adding)
    await escapeFrom(adding)

    const roadmap = await openEditRoadmapDialog(page)
    await expectPanel(page, roadmap)
    await escapeFrom(roadmap)

    const removal = await askToRemove(page, ITEM)
    const { box, size } = await panelBox(page, removal)
    expect(box.right).toBeLessThan(size.width)
    expect(box.height).toBeLessThan(size.height / 2)
    expect(await scrolls(removal)).toBe(false)
  })

  test("on a phone, the form rises from the foot at full width and scrolls as one piece: its title, close button and buttons scroll with the fields (S7, STY-076 S3, S4)", async ({
    page,
  }) => {
    await page.setViewportSize(PHONE)
    await openProductA(page)

    const dialog = await openEditItemDialog(page, ITEM)

    const { box, size } = await panelBox(page, dialog)
    expect(box.x).toBeCloseTo(0, 0)
    expect(box.width).toBeCloseTo(size.width, 0)
    expect(box.bottom).toBeCloseTo(size.height, 0)
    expect(box.y).toBeGreaterThan(0)
    const title = dialog.getByRole("heading", { name: "Edit this item" })
    const cancel = dialog.getByRole("button", { name: "Cancel" })
    expect(await scrolls(dialog)).toBe(true)
    expect(
      await slot(dialog, "dialog-body").evaluate(
        (e) => getComputedStyle(e).overflowY,
      ),
    ).toBe("visible")
    // As it opens, the title and the close button are in view, the title's text
    // clear of the button (STY-068 S1).
    const close = cornerClose(dialog)
    expect(await isInView(page, title)).toBe(true)
    expect(await isInView(page, close)).toBe(true)
    const room = await title.evaluate(
      (heading) =>
        heading.getBoundingClientRect().right -
        Number.parseFloat(getComputedStyle(heading).paddingRight),
    )
    expect(room).toBeLessThanOrEqual((await boxOf(close)).x)
    expect(await isInView(page, cancel)).toBe(false)

    await cancel.scrollIntoViewIfNeeded()

    expect(await isInView(page, cancel)).toBe(true)
    expect(await isInView(page, title)).toBe(false)
    expect(await isInView(page, close)).toBe(false)
  })

  test("on a short, wide screen, the panel is at the right and scrolls as one piece (S8, STY-076 S4)", async ({
    page,
  }) => {
    await page.setViewportSize(LANDSCAPE)
    await openProductA(page)

    const dialog = await openEditItemDialog(page, ITEM)

    await expectPanel(page, dialog)
    expect(await scrolls(dialog)).toBe(true)
    expect(
      await slot(dialog, "dialog-body").evaluate(
        (e) => getComputedStyle(e).overflowY,
      ),
    ).toBe("visible")
    const title = dialog.getByRole("heading", { name: "Edit this item" })
    const cancel = dialog.getByRole("button", { name: "Cancel" })
    expect(await isInView(page, title)).toBe(true)
    expect(await isInView(page, cancel)).toBe(false)

    await cancel.scrollIntoViewIfNeeded()

    expect(await isInView(page, cancel)).toBe(true)
    expect(await isInView(page, title)).toBe(false)
    expect(await isInView(page, cornerClose(dialog))).toBe(false)
  })

  test("the session warning shows centred above the panel, and focus returns into the panel when it closes (S9)", async ({
    page,
  }) => {
    await page.clock.install()
    await page.setViewportSize(LAPTOP)
    await openProductA(page)
    const dialog = await openEditItemDialog(page, ITEM)
    const outcome = dialog.getByRole("textbox", { name: "Expected outcome" })
    await outcome.fill("Typed before the warning")

    await page.clock.fastForward(sessionMs() - SESSION_WARNING_MS)

    const warning = page.getByRole("alertdialog", {
      name: "Your session is about to end",
    })
    await expect(warning).toBeVisible()
    const { box, size } = await panelBox(page, warning)
    expect(box.x + box.width / 2).toBeCloseTo(size.width / 2, -1)
    expect(
      await page.evaluate(
        ([x, y]) =>
          document
            .elementFromPoint(x ?? 0, y ?? 0)
            ?.closest('[role="alertdialog"]') !== null,
        [box.x + box.width / 2, box.y + box.height / 2],
      ),
    ).toBe(true)
    await escapeFrom(warning)
    await expect(dialog).toBeVisible()
    await expect(outcome).toHaveValue("Typed before the warning")
    await expect(dialog.locator(":focus")).toHaveCount(1)
  })

  test("shows the panel in place, without sliding (S10)", async ({ page }) => {
    await page.setViewportSize(LAPTOP)
    await openProductA(page)

    await editItemButton(page, ITEM).click()

    const dialog = page.getByRole("dialog", { name: "Edit this item" })
    await expect(dialog).toBeVisible()
    await expectPanel(page, dialog)
    // Under way or ended, the slide's duration is the computed style's, in seconds.
    expect(
      await dialog.evaluate((e) =>
        getComputedStyle(e)
          .animationDuration.split(",")
          .every((duration) => Number.parseFloat(duration) < 0.001),
      ),
    ).toBe(true)
  })
})

// FormDialog holds every form: one form's run holds them all.
test("a click outside the item's form does nothing, and its close button closes it, focus back on Edit (STY-068 S2, S3)", async ({
  page,
}) => {
  await openProductA(page)
  const dialog = await openEditItemDialog(page, ITEM)

  await clickOutside(page, dialog)
  await expect(dialog).toBeVisible()
  await cornerClose(dialog).click()

  await expect(dialog).toBeHidden()
  await expect(editItemButton(page, ITEM)).toBeFocused()
})

test("on a laptop, a failed Add a roadmap is said in the footer above Add roadmap and Cancel, in view (STY-076 S5)", async ({
  page,
  sheets,
}) => {
  await page.setViewportSize(LAPTOP)
  const dialog = await openAddRoadmapDialog(page)
  await dialog
    .getByRole("textbox", { name: "Product name" })
    .fill("Community Nursing roadmap")

  sheets.failWith(401)
  await dialog.getByRole("button", { name: "Add roadmap" }).click()

  const alert = dialog.getByRole("alert")
  await expect(alert).toContainText("Your session expired")
  await expect(slot(dialog, "dialog-footer").getByRole("alert")).toBeVisible()
  expect(await isInView(page, alert)).toBe(true)
  const [alertBox, addBox] = await boxesOf(
    alert,
    dialog.getByRole("button", { name: "Add roadmap" }),
  )
  expect(alertBox.bottom).toBeLessThanOrEqual(addBox.y)
  await expect(
    dialog.getByRole("textbox", { name: "Product name" }),
  ).toHaveValue("Community Nursing roadmap")
})

test("on a laptop, a field that takes focus scrolls into the body, clear of the pinned header and footer (STY-076 S7)", async ({
  page,
}) => {
  await page.setViewportSize(LAPTOP)
  await openProductA(page)
  const dialog = await openEditItemDialog(page, ITEM)
  const last = dialog.getByRole("button", { name: "Add details" })

  await last.focus()

  const [lastBox, header, footer] = await boxesOf(
    last,
    slot(dialog, "dialog-header"),
    slot(dialog, "dialog-footer"),
  )
  expect(lastBox.y).toBeGreaterThanOrEqual(header.bottom)
  expect(lastBox.bottom).toBeLessThanOrEqual(footer.y)
})

test("on a laptop, the add-item form pins too: its buttons stay in view while its fields scroll, and so does the note after an item is added (STY-076 S1, S2)", async ({
  page,
}) => {
  await page.setViewportSize(LAPTOP)
  await openProductA(page)
  const dialog = await openAddItemDialog(page)
  const body = slot(dialog, "dialog-body")
  const parts = [
    dialog.getByRole("heading", { name: "Add an item" }),
    cornerClose(dialog),
    dialog.getByRole("button", { name: "Add item", exact: true }),
    dialog.getByRole("button", { name: "Add and start another" }),
    dialog.getByRole("button", { name: "Cancel" }),
  ]

  expect(await scrolls(body)).toBe(true)
  for (const part of parts) expect(await isInView(page, part)).toBe(true)

  await dialog.getByRole("textbox", { name: "Title" }).fill("Another item")
  await dialog
    .getByRole("combobox", { name: "Horizon or section" })
    .selectOption({ label: "Next" })
  await dialog.getByRole("button", { name: "Add and start another" }).click()

  const added = dialog.getByRole("status").getByText("was added.")
  await expect(added).toBeVisible()
  expect(await isInView(page, added)).toBe(true)
  await expectWithin(dialog, dialog.getByRole("status").getByRole("note"))
  for (const part of parts) expect(await isInView(page, part)).toBe(true)
  expect(await scrolls(body)).toBe(true)
})

/**
 * On the smallest pinned screen, retitles the item to `title` and opens the question its
 * Remove asks, whose header the title makes scroll.
 */
async function askAboutALongTitle(
  page: Page,
  title = LONGEST_TITLE,
): Promise<{ dialog: Locator; header: Locator; title: string }> {
  await page.setViewportSize({ width: 640, height: 500 })
  await openProductA(page)
  const form = await openEditItemDialog(page, ITEM)
  await form.getByRole("textbox", { name: "Title" }).fill(title)
  await form.getByRole("button", { name: "Done" }).click()
  await expect(form).toBeHidden()
  const dialog = await askToRemove(page, title)
  return { dialog, header: slot(dialog, "dialog-header"), title }
}

test("on the smallest pinned screen, a removal question about an item with a very long title keeps its buttons in view (STY-076 S2)", async ({
  page,
}) => {
  const { dialog, header } = await askAboutALongTitle(page)

  expect(await scrolls(header)).toBe(true)
  for (const part of [
    cornerClose(dialog),
    dialog.getByRole("button", { name: "Remove", exact: true }),
    dialog.getByRole("button", { name: "Cancel" }),
  ]) {
    expect(await isInView(page, part)).toBe(true)
  }
})

/** The popup's 1px border, which clips, and the ring's 3px outline, drawn inside it. */
const RING_CLEARANCE = 1 + 3

/** A pinned header's padding, top and bottom, before its inset (`pt-6`, `pb-4`). */
const HEADER_PADDING = 24 + 16

/** The share of the screen's height a pinned header may take (`max-h-[40dvh]`). */
const HEADER_SHARE = 0.4

test("on the smallest pinned screen, a keyboard user reaches and scrolls the header a very long title makes scroll, its ring whole (CHO-026 S1)", async ({
  page,
}) => {
  const { dialog, header, title } = await askAboutALongTitle(page)
  // Nothing in it takes focus, so the header is the dialog's first stop, where focus
  // starts: a region named by the title, that the arrow keys scroll.
  const region = dialog.getByRole("region", { name: `Remove “${title}”?` })
  await expect(region).toBeFocused()

  await page.keyboard.press("ArrowDown")

  await expect
    .poll(() => header.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(0)

  // Tabbed to, it shows the focus ring, clear of the popup's clipped edges.
  await page.keyboard.press("Tab")
  await expect(
    dialog.getByRole("button", { name: "Move to Not doing" }),
  ).toBeFocused()
  await tabTo(page, region, "Shift+Tab", 1)
  const colours = await focusColours(page)
  await expect.poll(() => indicatorOf(region, colours)).toBe("ring")
  const [popupBox, headerBox] = await boxesOf(dialog, header)
  expect(headerBox.x - popupBox.x).toBeGreaterThanOrEqual(RING_CLEARANCE)
  expect(headerBox.y - popupBox.y).toBeGreaterThanOrEqual(RING_CLEARANCE)
  expect(popupBox.right - headerBox.right).toBeGreaterThanOrEqual(
    RING_CLEARANCE,
  )
})

test("on a pinned screen, a header a few pixels taller than its two fifths stays a stop as it settles (CHO-026 S1)", async ({
  page,
}) => {
  const { dialog, header } = await askAboutALongTitle(page)
  const region = dialog.getByRole("region")
  await expect(region).toBeFocused()
  // The header's content, without its padding: what decides whether it scrolls.
  const content = await header.evaluate((element) => {
    const { paddingTop, paddingBottom } = getComputedStyle(element)
    return (
      element.scrollHeight -
      Number.parseFloat(paddingTop) -
      Number.parseFloat(paddingBottom)
    )
  })

  // A window whose two fifths leave the header, with its padding, 3px over: the inset
  // that shows its ring must not make it fit.
  await page.setViewportSize({
    width: 640,
    height: Math.round((content + HEADER_PADDING - 3) / HEADER_SHARE),
  })

  const states = await header.evaluate(async (element) => {
    const seen: (string | null)[] = []
    for (let frame = 0; frame < 10; frame += 1) {
      await new Promise((resolve) => requestAnimationFrame(resolve))
      seen.push(element.getAttribute("tabindex"))
    }
    return seen
  })
  expect(states).toEqual(Array.from({ length: 10 }, () => "0"))
  await expect(region).toBeFocused()
})

test("on the smallest pinned screen, the add-item form keeps its buttons in view after an item with a very long title is added (STY-076 S2)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 640, height: 500 })
  await openProductA(page)
  const dialog = await openAddItemDialog(page)
  await dialog.getByRole("textbox", { name: "Title" }).fill(LONGEST_TITLE)
  await dialog
    .getByRole("combobox", { name: "Horizon or section" })
    .selectOption({ label: "Next" })

  await dialog.getByRole("button", { name: "Add and start another" }).click()

  const note = dialog.getByRole("status").getByRole("note")
  await expect(note).toBeVisible()
  // Its title is cut at three lines, so it leaves the form its room.
  const box = await boxOf(note)
  expect(box.height).toBeLessThan(120)
  for (const part of [
    dialog.getByRole("heading", { name: "Add an item" }),
    dialog.getByRole("button", { name: "Add item", exact: true }),
    dialog.getByRole("button", { name: "Cancel" }),
  ]) {
    expect(await isInView(page, part)).toBe(true)
  }
})

for (const surface of ["side panel", "dialog"] as const) {
  test(`on the smallest pinned screen, the add-item ${surface} stays put when its buttons are scrolled into view (DEF-026)`, async ({
    page,
  }) => {
    // A scroll into view, as a click's retry makes, scrolls each box around its target:
    // the pinned popup is none, or its title would leave the screen (DEF-026).
    if (surface === "dialog") await useDialog(page)
    await page.setViewportSize({ width: 640, height: 500 })
    await openProductA(page)
    const dialog = await openAddItemDialog(page)
    const cancel = dialog.getByRole("button", { name: "Cancel" })
    const parts = [
      dialog.getByRole("heading", { name: "Add an item" }),
      cornerClose(dialog),
      dialog.getByRole("button", { name: "Add item", exact: true }),
      cancel,
    ]

    for (const block of ["start", "center", "end"] as const) {
      await cancel.evaluate((button, at) => {
        button.scrollIntoView({ block: at })
      }, block)
      for (const part of parts) expect(await isInView(page, part)).toBe(true)
    }
  })
}
