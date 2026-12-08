import AxeBuilder from "@axe-core/playwright"
import type { Page } from "@playwright/test"

import { disconnectFromHeader } from "./fixtures/account-menu"
import {
  askToRemove,
  changeItem,
  clickOutside,
  confirmPublish,
  openAddRoadmapDialog,
  publishOnce,
  reconnectButton,
  reviewFooterClose,
} from "./fixtures/dialogs"
import {
  addItem,
  addItemButtons,
  openAddItemDialog,
  openEditRoadmapDialog,
  openEditItemDialog,
} from "./fixtures/form-dialogs"
import { SESSION_WARNING_MS, sessionMs } from "./fixtures/fake-gis"
import { fieldOf } from "./fixtures/item-locators"
import { scrollsSideways } from "./fixtures/layout"
import { openWithItems, withItems, words } from "./fixtures/long-fields"
import { openMenu } from "./fixtures/menus"
import {
  EXAMPLE_INDEX_ROWS,
  EXAMPLE_SPREADSHEET_WITH_LISTS,
  roadmapRow,
  withRoadmapIndex,
  withTabItems,
} from "./fixtures/fake-sheets"
import { escapeFrom } from "./fixtures/keyboard"
import {
  THEMES,
  type Theme,
  expectTheme,
  useDialog,
  useLanguage,
  useTheme,
} from "./fixtures/look"
import {
  conflictReview,
  goToList,
  jumpTo,
  moreButton,
  openLongRoadmap,
  openConflictReview,
  refusal,
} from "./fixtures/roadmap-page"
import { openProductDetails } from "./fixtures/product-details"
import { connect, expect, roadmapCards, test } from "./fixtures/test"

const [header = []] = EXAMPLE_INDEX_ROWS

/** WCAG 2.2 A and AA rules. */
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]

async function expectNoAxeViolations(
  page: Page,
  theme: Theme,
  {
    only,
    menuOpen = false,
  }: {
    only?: string
    /**
     * A menu is open: Base UI's focus guards, hidden and tabbable while it is, return
     * focus to its trigger. axe passes them only when something covers the screen's
     * centre, its sign of a modal open, so a trigger scrolled to the centre (as two
     * columns of cards beside the navigation put a Move button, STY-054) fails them.
     */
    menuOpen?: boolean
  } = {},
) {
  await expectTheme(page, theme)
  let builder = new AxeBuilder({ page }).withTags(WCAG_TAGS)
  if (only) builder = builder.include(only)
  if (menuOpen) builder = builder.exclude("[data-base-ui-focus-guard]")
  const { violations } = await builder.analyze()
  const summary = violations.map(({ id, nodes }) => ({
    id,
    targets: nodes.map(({ target }) => target.join(" ")),
  }))
  expect(summary).toEqual([])
}

// Still, so contrast is checked on settled colours rather than mid-animation.
test.use({ reducedMotion: "reduce" })

for (const theme of THEMES) {
  test.describe(`${theme} theme`, () => {
    test.beforeEach(async ({ page }) => {
      await useTheme(page, theme)
    })

    test("landing page", async ({ page }) => {
      await page.goto("./")
      await expect(page.getByRole("status")).toHaveText("Not connected")
      await expectNoAxeViolations(page, theme)
    })

    test("roadmaps", async ({ page }) => {
      await page.goto("./")
      await connect(page)
      await expect(roadmapCards(page)).toHaveCount(3)
      await expectNoAxeViolations(page, theme)
    })

    test("roadmaps with very light, very dark and no colours (S6)", async ({
      page,
      sheets,
    }) => {
      const row = (sheet: string, colour: string) =>
        roadmapRow({
          Sheet: sheet,
          Enabled: "Yes",
          Title: `Roadmap ${sheet}`,
          Category: "Urgent & Emergency Care",
          Family: "Colours",
          "Status label": "Beta",
          "Last updated": "2026-10-01",
          Colour: colour,
          "Service description": "What it does and who it helps.",
          "Product Lead": "Alex Jones",
        })
      sheets.spreadsheet = withRoadmapIndex([
        header,
        row("light", "#ffffff"),
        row("dark", "#000000"),
        row("none", ""),
      ])
      await page.goto("./")
      await connect(page)
      await expect(roadmapCards(page)).toHaveCount(3)
      await expectNoAxeViolations(page, theme)
    })

    test("the item form as a side panel, a laptop's and a short window's (STY-077)", async ({
      page,
    }) => {
      await page.goto("./#/roadmaps/producta")
      await connect(page)
      await expect(
        page.getByRole("heading", { level: 3, name: "Minimal card" }),
      ).toBeVisible()

      const panel = await openEditItemDialog(page, "Minimal card")
      await expectNoAxeViolations(page, theme)
      await escapeFrom(panel)

      await page.setViewportSize({ width: 844, height: 390 })
      await openEditItemDialog(page, "Minimal card")
      await expectNoAxeViolations(page, theme)
    })

    test("the item form as a dialog, once a Product Lead chooses it (STY-083)", async ({
      page,
    }) => {
      await useDialog(page)
      await page.goto("./#/roadmaps/producta")
      await connect(page)
      await expect(
        page.getByRole("heading", { level: 3, name: "Minimal card" }),
      ).toBeVisible()

      await openEditItemDialog(page, "Minimal card")

      await expectNoAxeViolations(page, theme)
    })

    test("a roadmap's placement navigation on a phone: Jump to open with a change pending, a placement jumped to in the stuck strip, then Product details open (STY-053, STY-060)", async ({
      page,
    }) => {
      await page.setViewportSize({ width: 375, height: 812 })
      await page.goto("./#/roadmaps/producta")
      await connect(page)
      const form = await openEditItemDialog(page, "Minimal card")
      await form.getByRole("textbox", { name: "Title" }).fill("A minimal card")
      await form.getByRole("button", { name: "Done" }).click()
      await expect(form).toBeHidden()
      const main = page.getByRole("main")

      const menu = await openMenu(jumpTo(page))
      await expectNoAxeViolations(page, theme, { menuOpen: true })

      await menu.getByRole("menuitem", { name: /^Later,/ }).click()
      await expect(
        main.getByRole("heading", { level: 2, name: "Later", exact: true }),
      ).toBeFocused()
      // The stuck strip, its Add an item and More icons (STY-060 S3).
      await expect(page.locator("[data-stuck]")).toBeVisible()
      await expectNoAxeViolations(page, theme)

      await page.evaluate(() => {
        window.scrollTo(0, 0)
      })
      await openProductDetails(page)
      await expectNoAxeViolations(page, theme)
    })

    for (const width of [1280, 375]) {
      test(`an item moved to Later, marked, as a card and as a compact row at ${String(width)}px (STY-071)`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 812 })
        await page.goto("./#/roadmaps/producta")
        await connect(page)
        const main = page.getByRole("main")
        await main
          .getByRole("button", { name: "Move Minimal card", exact: true })
          .click()
        await page.getByRole("menuitem", { name: "Later", exact: true }).click()
        await expect(main.getByText("Moved from Now")).toBeVisible()
        await expectNoAxeViolations(page, theme)

        await main
          .getByRole("button", {
            name: width >= 768 ? "Compact" : "Compact view",
          })
          .click()
        await expect(
          main.getByRole("button", { name: "Show the rest of Minimal card" }),
        ).toBeVisible()
        await expectNoAxeViolations(page, theme)

        // A row opened, its every field and a long field's "Show more" shown (STY-067
        // S13).
        await main
          .getByRole("button", {
            name: "Show the rest of Example card with every column",
          })
          .click()
        await expect(
          main.getByRole("button", {
            name: "Show more of the details of Example card with every column",
          }),
        ).toBeVisible()
        await expectNoAxeViolations(page, theme)
      })

      test(`the top of a roadmap not published at ${String(width)}px: its notice, Product details open, More open, then the banner dismissed (STY-065 S2, S3, S4, S5, S8)`, async ({
        page,
        sheets,
      }) => {
        await page.setViewportSize({ width, height: 900 })
        await openLongRoadmap(page, sheets, { tab: "ProductC" })
        const main = page.getByRole("main")
        await expect(
          main.getByRole("button", { name: "Publish roadmap" }),
        ).toBeVisible()
        await expectNoAxeViolations(page, theme)

        await openProductDetails(page)
        await expectNoAxeViolations(page, theme)

        await moreButton(page).click()
        await expect(page.getByRole("menu")).toBeVisible()
        await expectNoAxeViolations(page, theme, { menuOpen: true })
        await escapeFrom(page.getByRole("menu"))

        await page.getByRole("button", { name: "Dismiss message" }).click()
        await expect(page.locator("[data-slot=phase-banner]")).toHaveCount(0)
        await expectNoAxeViolations(page, theme)
      })
    }

    test("the shell's navigation beside a roadmap's page, then folded to its rail with a tooltip shown (STY-054)", async ({
      page,
    }) => {
      await page.goto("./#/roadmaps/producta")
      await connect(page)
      const navigation = page.getByRole("navigation", { name: "Roadmaps" })
      await expect(
        navigation.getByRole("link", { name: "Product A roadmap" }),
      ).toHaveAttribute("aria-current", "page")
      // Once the items are read: until then "Add an item" is unavailable.
      await expect(
        page.getByRole("heading", {
          level: 3,
          name: "Example card with every column",
        }),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)

      await page.getByRole("button", { name: "Fold the navigation" }).click()
      await navigation.getByRole("link", { name: "Product B roadmap" }).hover()
      await expect(page.locator("[data-slot=tooltip-content]")).toHaveText(
        "Product B roadmap",
      )
      await expectNoAxeViolations(page, theme)
    })

    test("the shell's navigation as a drawer on a phone (STY-054 S5)", async ({
      page,
    }) => {
      await page.setViewportSize({ width: 375, height: 800 })
      await page.goto("./#/roadmaps/producta")
      await connect(page)
      await expect(
        page.getByRole("heading", {
          level: 3,
          name: "Example card with every column",
        }),
      ).toBeVisible()
      await page
        .getByRole("banner")
        .getByRole("button", { name: "Menu" })
        .click()
      await expect(page.getByRole("dialog", { name: "Menu" })).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("the navigation's search: narrowed with a part underlined, then matching nothing, and in the drawer (STY-061)", async ({
      page,
    }) => {
      await page.goto("./")
      await connect(page)
      const navigation = page.getByRole("navigation", { name: "Roadmaps" })
      const search = navigation.getByRole("searchbox", {
        name: "Search roadmaps",
      })
      await search.fill("product a")
      await expect(navigation.getByRole("link")).toHaveCount(3)
      await expectNoAxeViolations(page, theme)

      await search.fill("xyz")
      await expect(
        navigation.getByText("No roadmaps match “xyz”"),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)

      await page.setViewportSize({ width: 375, height: 800 })
      await page
        .getByRole("banner")
        .getByRole("button", { name: "Menu" })
        .click()
      await expect(page.getByRole("dialog", { name: "Menu" })).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("the navigation's families: one closed, all closed, and in the drawer (STY-062)", async ({
      page,
    }) => {
      await page.goto("./")
      await connect(page)
      const navigation = page.getByRole("navigation", { name: "Roadmaps" })
      await navigation.getByRole("button", { name: "Single Record" }).click()
      await expectNoAxeViolations(page, theme)

      await navigation
        .getByRole("button", { name: "Close all families" })
        .click()
      await expect(
        navigation.getByRole("button", { name: "Open all families" }),
      ).toBeFocused()
      await expectNoAxeViolations(page, theme)

      await page.setViewportSize({ width: 375, height: 800 })
      await page
        .getByRole("banner")
        .getByRole("button", { name: "Menu" })
        .click()
      await expect(page.getByRole("dialog", { name: "Menu" })).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("the navigation's count: pressed to show only the roadmaps with changes, folded to its rail, and in the drawer (STY-063)", async ({
      page,
    }) => {
      await page.goto("./#/roadmaps/producta")
      await connect(page)
      await changeItem(page, "producta", "Example card with every column")
      await changeItem(page, "productb", "Building the core service")
      await page.goto("./#/families")
      const navigation = page.getByRole("navigation", { name: "Roadmaps" })
      const count = navigation.getByRole("button", {
        name: "2 roadmaps have unpublished changes",
      })
      await count.click()
      await expect(count).toHaveAttribute("aria-pressed", "true")
      await expectNoAxeViolations(page, theme)

      await page.getByRole("button", { name: "Fold the navigation" }).click()
      await expectNoAxeViolations(page, theme)

      await page.setViewportSize({ width: 375, height: 800 })
      await page
        .getByRole("banner")
        .getByRole("button", { name: /^Menu/ })
        .click()
      await expect(page.getByRole("dialog", { name: "Menu" })).toBeVisible()
      // Still pressed, as the narrowing lasts while the navigation changes form.
      await expect(count).toHaveAttribute("aria-pressed", "true")
      await expectNoAxeViolations(page, theme)
    })

    for (const [language, connectName, itemTitle] of [
      ["en", "Connect Google", "Example card with every column"],
      ["cy", "Cysylltu â Google", "Cerdyn enghreifftiol gyda phob colofn"],
    ] as const) {
      test(`a roadmap's page on a phone in ${language} (STY-021 S11)`, async ({
        page,
      }) => {
        await useLanguage(page, language)
        await page.setViewportSize({ width: 375, height: 800 })
        await page.goto("./#/roadmaps/producta")
        await connect(page, connectName)
        await expect(
          page.getByRole("heading", { level: 3, name: itemTitle }),
        ).toBeVisible()

        expect(await scrollsSideways(page)).toBe(false)
        const levels = await page
          .getByRole("main")
          .getByRole("heading")
          .evaluateAll((headings) =>
            headings.map((heading) => Number(heading.tagName.slice(1))),
          )
        expect(levels[0]).toBe(1)
        // Each heading is at most one level below the one before it.
        expect(
          levels.filter((level, index) => level - (levels[index - 1] ?? 0) > 1),
        ).toEqual([])
        expect(new Set(levels)).toEqual(new Set([1, 2, 3]))
        // The page's own content: the narrow header's home link fails 2.5.3 in English
        // on every page (DEF-002).
        await expectNoAxeViolations(page, theme, { only: "main" })
      })
    }

    test("editing a roadmap, then publishing it (STY-025)", async ({
      page,
    }) => {
      const item = "Example card with every column"
      await page.goto("./#/roadmaps/producta")
      await connect(page)
      await expect(
        page.getByRole("heading", { level: 3, name: item }),
      ).toBeVisible()
      const main = page.getByRole("main")

      // A form open with a field in error.
      const form = await openEditItemDialog(page, item)
      await form.getByRole("textbox", { name: "Title" }).fill("")
      await form.getByRole("button", { name: "Done" }).click()
      await expect(form.getByText("Enter a title")).toBeVisible()
      await expectNoAxeViolations(page, theme)

      // A pending change: the marker, the publish bar and the roadmap dialog, opened
      // and then with a field in error (STY-043).
      await form.getByRole("textbox", { name: "Title" }).fill("A clearer card")
      await form.getByRole("button", { name: "Done" }).click()
      const editing = await openEditRoadmapDialog(page)
      await expectNoAxeViolations(page, theme)
      const roadmapTitle = editing.getByRole("textbox", {
        name: "Product name",
      })
      await roadmapTitle.fill("")
      await editing.getByRole("button", { name: "Done" }).click()
      await expect(editing.getByText("Enter a product name")).toBeVisible()
      await expectNoAxeViolations(page, theme)
      await roadmapTitle.fill("Product A, renamed")
      await editing.getByRole("button", { name: "Done" }).click()

      await main.getByRole("button", { name: "Publish changes" }).click()
      const dialog = page.getByRole("alertdialog")
      await expect(dialog).toBeVisible()
      await expectNoAxeViolations(page, theme)

      await confirmPublish(page)
      await expectNoAxeViolations(page, theme)
    })

    test("the hold after a publish that couldn't be read back, then a failed Refresh (DEF-015)", async ({
      page,
      sheets,
    }) => {
      const item = "Example card with every column"
      await page.goto("./#/roadmaps/producta")
      await connect(page)
      const main = page.getByRole("main")
      const form = await openEditItemDialog(page, item)
      await form.getByRole("textbox", { name: "Title" }).fill("A clearer card")
      await form.getByRole("button", { name: "Done" }).click()
      sheets.failReadsAfterNextWrite(503)

      await main.getByRole("button", { name: "Publish changes" }).click()
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: "Publish changes" })
        .click()
      const hold = page.getByRole("alertdialog", {
        name: "Your changes were published",
      })
      await expect(hold).toBeVisible({ timeout: 15_000 })
      await expectNoAxeViolations(page, theme)

      // Only a Refresh that reads ends the hold: a click outside it and Tab leave it.
      // Nothing here differs by theme, so one run holds it.
      if (theme === "light") {
        await clickOutside(page, hold)
        await page.keyboard.press("Tab")
        await expect(hold).toBeVisible()
        await expect(
          hold.getByRole("button", { name: "Refresh" }),
        ).toBeFocused()
      }

      await hold.getByRole("button", { name: "Refresh" }).click()
      await expect(
        hold.getByText("Couldn't refresh your roadmaps"),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("publishing a roadmap: its dialog, a refusal, then the published notice (STY-035)", async ({
      page,
      sheets,
    }) => {
      const rows = EXAMPLE_INDEX_ROWS.map((row) => [...row])
      const productC = rows.find((row) => row[0] === "ProductC")
      if (productC) productC[header.indexOf("Colour")] = "#9a8"
      sheets.spreadsheet = withRoadmapIndex(rows)
      await page.goto("./#/roadmaps/productc")
      await connect(page)
      const main = page.getByRole("main")

      await main.getByRole("button", { name: "Publish roadmap" }).click()
      const dialog = page.getByRole("alertdialog")
      await expect(dialog).toBeVisible()
      await expectNoAxeViolations(page, theme)

      await dialog.getByRole("button", { name: "Publish roadmap" }).click()
      await expect(main.getByRole("alert")).toContainText("3 digits")
      await expectNoAxeViolations(page, theme)

      if (productC) productC[header.indexOf("Colour")] = "#99aa88"
      sheets.spreadsheet = withRoadmapIndex(rows)
      await main.getByRole("button", { name: "Publish roadmap" }).click()
      await dialog.getByRole("button", { name: "Publish roadmap" }).click()
      await expect(main.getByText(/is published\./)).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("an empty roadmap on a phone in Cymraeg, then its publish dialog saying so (STY-042)", async ({
      page,
      sheets,
    }) => {
      await useLanguage(page, "cy")
      await page.setViewportSize({ width: 375, height: 800 })
      sheets.spreadsheet = withTabItems("ProductC")
      await page.goto("./#/roadmaps/productc")
      await connect(page, "Cysylltu â Google")
      const main = page.getByRole("main")
      await expect(
        main.getByRole("heading", { name: "Dim eitemau eto" }),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme, { only: "main" })

      await main.getByRole("button", { name: "Cyhoeddi'r map trywydd" }).click()
      const dialog = page.getByRole("alertdialog")
      await expect(dialog).toContainText(
        "Bydd y wefan gyhoeddus yn ei ddangos heb eitemau.",
      )
      await expectNoAxeViolations(page, theme, { only: "[role=alertdialog]" })
    })

    test("adding an item: the dialog empty, refused and after adding one, then the new item's card and the publish dialog that lists it (STY-046, STY-047)", async ({
      page,
    }) => {
      await page.goto("./#/roadmaps/producta")
      await connect(page)
      const main = page.getByRole("main")
      await expect(
        main.getByRole("heading", { level: 3, name: "Minimal card" }),
      ).toBeVisible()

      const dialog = await openAddItemDialog(page)
      await expectNoAxeViolations(page, theme)

      // A blank title and no horizon, each said at its field.
      await dialog
        .getByRole("button", { name: "Add item", exact: true })
        .click()
      await expect(dialog.getByText("Enter a title")).toBeVisible()
      await expectNoAxeViolations(page, theme)

      // "Add and start another": the form empty again, under what was added.
      await dialog
        .getByRole("textbox", { name: "Title" })
        .fill("Choose a clinic closer to home")
      await dialog
        .getByRole("combobox", { name: "Horizon or section" })
        .selectOption({ label: "Next" })
      await dialog
        .getByRole("button", { name: "Add and start another" })
        .click()
      await expect(dialog.getByRole("status")).not.toBeEmpty()
      await expectNoAxeViolations(page, theme)

      // The new item's card, tagged "New" with Remove, and the publish bar.
      await dialog.getByRole("button", { name: "Cancel" }).click()
      await expect(main.getByText("1 unpublished change")).toBeVisible()
      await expectNoAxeViolations(page, theme, { only: "main" })

      // The publish dialog, listing the new item as new (STY-047 S2).
      await main.getByRole("button", { name: "Publish changes" }).click()
      await expect(
        page.getByRole("alertdialog").getByText("New item, title only"),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("an empty roadmap's panel with “Add an item”, then its first item in “Publish roadmap”, on a phone (STY-046, STY-047)", async ({
      page,
      sheets,
    }) => {
      await page.setViewportSize({ width: 375, height: 800 })
      sheets.spreadsheet = withTabItems("ProductC")
      await page.goto("./#/roadmaps/productc")
      await connect(page)
      await expect(addItemButtons(page)).toHaveCount(2)
      await expectNoAxeViolations(page, theme, { only: "main" })

      // The adding form on a phone, as it opens from the panel.
      const dialog = await openAddItemDialog(page, {
        opener: addItemButtons(page).last(),
      })
      await expectNoAxeViolations(page, theme, { only: "[role=dialog]" })
      await dialog.getByRole("button", { name: "Cancel" }).click()

      // "Publish roadmap" on a phone, listing the new item that goes with it (STY-047).
      await addItem(page, "Choose a clinic closer to home", "Now")
      // The new card is on screen, so the header is stuck and has moved "Publish
      // roadmap" into More: back at the top, it is a button again.
      await page.evaluate(() => {
        window.scrollTo(0, 0)
      })
      await page
        .getByRole("main")
        .getByRole("button", { name: "Publish roadmap" })
        .click()
      await expect(
        page.getByRole("alertdialog").getByText("New item, title only"),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme, { only: "[role=alertdialog]" })
    })

    test("an item's removal: the question Remove asks, the removed card, then a co-lead's change to review, on a phone (STY-049)", async ({
      page,
      sheets,
    }) => {
      await page.setViewportSize({ width: 375, height: 812 })
      await page.goto("./#/roadmaps/producta")
      await connect(page)
      const main = page.getByRole("main")
      await publishOnce(page)

      const dialog = await askToRemove(page, "Card being explored")
      await expectNoAxeViolations(page, theme)
      await dialog.getByRole("button", { name: "Remove", exact: true }).click()
      await expect(
        main.getByRole("button", { name: "Undo removal Card being explored" }),
      ).toBeFocused()
      await expectNoAxeViolations(page, theme)

      sheets.coLead("ProductA", "Card being explored", "Phase", "Beta")
      await main.getByRole("button", { name: "Publish changes" }).click()
      const publish = page.getByRole("alertdialog")
      await expect(publish).toContainText("Removed")
      await expectNoAxeViolations(page, theme)
      await confirmPublish(page, refusal(page))
      const review = await openConflictReview(page)
      await expect(
        review.getByRole("button", {
          name: "Remove anyway Card being explored",
        }),
      ).toBeFocused()
      await expectNoAxeViolations(page, theme)
    })

    test("an item's Move menu, then the moved item, on a page with an unplaced item (STY-031)", async ({
      page,
      sheets,
    }) => {
      sheets.coLead("ProductA", "Minimal card", "Horizon", "Soon")
      await page.goto("./#/roadmaps/producta")
      await connect(page)
      const main = page.getByRole("main")
      await main
        .getByRole("button", { name: "Move Discovery card", exact: true })
        .click()
      await expect(page.getByRole("menu")).toBeVisible()
      await expectNoAxeViolations(page, theme, { menuOpen: true })

      await page.getByRole("menuitem", { name: "Recently delivered" }).click()
      await expect(page.getByRole("menu")).toHaveCount(0)
      await expectNoAxeViolations(page, theme)
    })

    test("a placement's order: the Move menu's positions, the heading once it is changed, the publish dialog, then a co-lead's change to review, on a phone (STY-050)", async ({
      page,
      sheets,
    }) => {
      await page.setViewportSize({ width: 375, height: 812 })
      await page.goto("./#/roadmaps/producta")
      await connect(page)
      const main = page.getByRole("main")
      await publishOnce(page)

      await main
        .getByRole("button", {
          name: "Move Card awaiting release",
          exact: true,
        })
        .click()
      await expect(page.getByRole("menu")).toContainText("In Now: 3 of 3")
      await expectNoAxeViolations(page, theme, { menuOpen: true })

      await page.getByRole("menuitem", { name: "To the top" }).click()
      await expect(
        main.getByRole("button", { name: "Undo order Now" }),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)

      sheets.coLead("ProductA", "Card being explored", "Horizon", "Now")
      await main.getByRole("button", { name: "Publish changes" }).click()
      const dialog = page.getByRole("alertdialog")
      await expect(dialog).toContainText("Order changed")
      await expectNoAxeViolations(page, theme)

      await confirmPublish(page, refusal(page))
      await expectNoAxeViolations(page, theme)

      // The review opens in a dialog, which the page behind it gives way to.
      const review = await openConflictReview(page)
      await expect(review.getByRole("term")).toHaveText([
        "Your order",
        "Current order",
      ])
      await expectNoAxeViolations(page, theme, { only: "[role=dialog]" })
    })

    test("an item's organisations, shut then open with an unknown code named, then the changed card (STY-034, STY-038)", async ({
      page,
      sheets,
    }) => {
      sheets.coLead(
        "ProductA",
        "Minimal card",
        "Organisations",
        "CAVUHB, CAVHB",
      )
      await page.goto("./#/roadmaps/producta")
      await connect(page)
      const main = page.getByRole("main")
      // The field starts shut, the unknown code named (STY-038 S5, S7).
      const form = await openEditItemDialog(page, "Minimal card")
      await expect(form.getByText(/CAVHB isn't recognised/)).toBeVisible()
      await expect(form.getByText("Cardiff and Vale")).toBeVisible()
      await expectNoAxeViolations(page, theme)

      await form.getByRole("button", { name: "Change organisations" }).click()
      const group = form.getByRole("group", { name: "Organisations" })
      await expect(group).toHaveAccessibleDescription(/CAVHB isn't recognised/)
      await group.getByRole("checkbox", { name: "Powys (PTHB)" }).click()
      await expectNoAxeViolations(page, theme)

      await form.getByRole("button", { name: "Done" }).click()
      await expect(main.getByText("Cardiff and Vale, Powys")).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("an item's tags: shut, open, a rename, a removal with Undo, a refusal, then the changed card (STY-037)", async ({
      page,
    }) => {
      const title = "Longer-term idea"
      await page.goto("./#/roadmaps/producta")
      await connect(page)
      const main = page.getByRole("main")
      const form = await openEditItemDialog(page, title)
      await expect(
        form.getByRole("button", { name: "Change tags" }),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)

      await form.getByRole("button", { name: "Change tags" }).click()
      const field = form.getByRole("group", { name: "Tags" })
      await expect(
        field.getByRole("textbox", { name: "Add a tag" }),
      ).toBeFocused()
      await expectNoAxeViolations(page, theme)

      await field.getByRole("button", { name: "Rename Service Z" }).click()
      await expect(
        field.getByRole("textbox", { name: "Rename Service Z" }),
      ).toBeFocused()
      await expectNoAxeViolations(page, theme)

      await field.getByRole("button", { name: "Remove Service Y" }).click()
      await expect(
        field.getByRole("button", { name: "Undo removing Service Y" }),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)

      await field.getByRole("textbox", { name: "Add a tag" }).fill("service z")
      await page.keyboard.press("Enter")
      await expect(field.getByRole("status")).toHaveText(
        "“Service Z” is already on this item.",
      )
      await field.getByRole("textbox", { name: "Add a tag" }).fill("zzz")
      await expect(field.getByText("No other tag matches “zzz”.")).toBeVisible()
      await expectNoAxeViolations(page, theme)

      await form.getByRole("button", { name: "Done" }).click()
      await expect(main.getByText("Service Z, zzz")).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("an item with no tags, and one whose Welsh tags can't be changed (STY-037)", async ({
      page,
    }) => {
      await page.goto("./#/roadmaps/producta")
      await connect(page)
      const empty = await openEditItemDialog(page, "Minimal card")
      await expect(empty.getByText("No tags")).toBeVisible()
      await empty.getByRole("button", { name: "Add tags" }).click()
      await expect(
        empty.getByRole("button", { name: "Add Service X, on 2 other items" }),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)
      await empty.getByRole("button", { name: "Cancel" }).click()

      const item = "Example card with every column"
      const locked = await openEditItemDialog(page, item)
      await expect(
        locked.getByText(/^These tags have Welsh versions/),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("an item's details: shut, open, nested, a refusal, a removal with Undo, then the changed card (STY-039)", async ({
      page,
    }) => {
      const title = "Earlier delivery this year"
      await page.goto("./#/roadmaps/producta")
      await connect(page)
      const main = page.getByRole("main")
      const form = await openEditItemDialog(page, title)
      await expect(
        form.getByRole("button", { name: "Change details" }),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)

      await form.getByRole("button", { name: "Change details" }).click()
      const field = form.getByRole("group", { name: "Details" })
      await expect(field.getByRole("textbox").first()).toBeFocused()
      await expectNoAxeViolations(page, theme)

      // A third level, by a hyphen typed at the start of each new detail.
      await page.keyboard.press("End")
      await page.keyboard.press("Enter")
      await page.keyboard.type("-Nested")
      await page.keyboard.press("Enter")
      await page.keyboard.type("-Third level")
      await expect(
        field.getByRole("textbox", {
          name: "Detail 3 of 4, nested under “Nested”",
        }),
      ).toBeFocused()
      await expectNoAxeViolations(page, theme)

      // A refusal: `aria-disabled` holds Playwright back, not the button.
      await field
        .getByRole("button", { name: "Move in Third level" })
        .click({ force: true })
      await expect(field.getByRole("status")).toHaveText(
        "It is already nested under the detail above.",
      )
      await expectNoAxeViolations(page, theme)

      await field.getByRole("button", { name: "Remove Third level" }).click()
      await expect(
        field.getByRole("button", { name: "Undo removing Third level" }),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)

      await form.getByRole("button", { name: "Done" }).click()
      await expect(main.getByText("Nested", { exact: true })).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("an item with no details (STY-039)", async ({ page }) => {
      await page.goto("./#/roadmaps/producta")
      await connect(page)
      const empty = await openEditItemDialog(page, "Minimal card")
      await expect(empty.getByText("No details")).toBeVisible()
      await empty.getByRole("button", { name: "Add details" }).click()
      await expect(
        empty.getByRole("textbox", { name: "Detail 1 of 1, top level" }),
      ).toBeFocused()
      await expectNoAxeViolations(page, theme)
    })

    test("an item with no organisations, its field shut then open (STY-038)", async ({
      page,
    }) => {
      await page.goto("./#/roadmaps/producta")
      await connect(page)
      const form = await openEditItemDialog(page, "Something we are not doing")
      await expect(form.getByText("No organisations")).toBeVisible()
      await expectNoAxeViolations(page, theme)

      await form.getByRole("button", { name: "Add organisations" }).click()
      await expect(
        form.getByRole("checkbox", { name: "All Wales (National)" }),
      ).toBeFocused()
      await expectNoAxeViolations(page, theme)
    })

    test("choosing a family, then its pending colour (STY-028)", async ({
      page,
      sheets,
    }) => {
      sheets.spreadsheet = EXAMPLE_SPREADSHEET_WITH_LISTS
      await page.goto("./#/roadmaps/producta")
      await connect(page)
      const editing = await openEditRoadmapDialog(page, { offersLists: true })
      const family = editing.getByRole("combobox", { name: "Family" })
      await family.selectOption("Medicines & Diagnostics")
      await expectNoAxeViolations(page, theme)

      await editing.getByRole("button", { name: "Done" }).click()
      const details = await openProductDetails(page)
      await expect(fieldOf(details, "Family")).toContainText(
        "Medicines & Diagnostics",
      )
      await expectNoAxeViolations(page, theme)
    })

    test("families, a family's form, then its confirmation (STY-029)", async ({
      page,
      sheets,
    }) => {
      sheets.spreadsheet = EXAMPLE_SPREADSHEET_WITH_LISTS
      await page.goto("./#/families")
      await connect(page)
      const main = page.getByRole("main")
      const change = main.getByRole("button", { name: "Change Single Record" })
      await expect(change).toBeVisible()
      await expectNoAxeViolations(page, theme)

      await change.click()
      const form = main.getByRole("form", { name: "Change Single Record" })
      await form.getByRole("textbox", { name: "Name" }).fill("")
      await form.getByRole("textbox", { name: "Colour" }).fill("#00796b")
      await form.getByRole("button", { name: "Save changes" }).click()
      await expect(form.getByText("Enter a name")).toBeVisible()
      await expectNoAxeViolations(page, theme)

      await form
        .getByRole("textbox", { name: "Name" })
        .fill("Shared Care Record")
      await form.getByRole("button", { name: "Save changes" }).click()
      await expect(page.getByRole("alertdialog")).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("adding a roadmap: the dialog open, refused, failed and expired, then the new roadmap's notice (STY-041)", async ({
      page,
      sheets,
    }) => {
      sheets.spreadsheet = EXAMPLE_SPREADSHEET_WITH_LISTS
      const dialog = await openAddRoadmapDialog(page, { offersLists: true })
      const title = dialog.getByRole("textbox", { name: "Product name" })
      const shortName = dialog.getByRole("textbox", { name: "Short name" })
      const add = dialog.getByRole("button", { name: "Add roadmap" })
      // Every attempt reads the list again, behind the dialog: a check waits for
      // that to end, or it reads Refresh's colours as they change.
      const listRead = () =>
        expect(
          page.getByRole("button", { name: "Refresh", includeHidden: true }),
        ).not.toHaveAttribute("aria-disabled", "true")
      await expectNoAxeViolations(page, theme)

      // Refused: a blank title, and a short name a tab already has.
      await shortName.fill("Families")
      await add.click()
      await expect(dialog.getByText("Enter a product name")).toBeVisible()
      await title.fill("Community Nursing roadmap")
      await add.click()
      await expect(
        dialog.getByText("This short name is already in use. Choose another."),
      ).toBeVisible()
      await listRead()
      await expectNoAxeViolations(page, theme)

      // Failed, then expired: "Add roadmap" asks to reconnect (STY-057).
      await shortName.fill("Community Nursing")
      sheets.failWith(403)
      await add.click()
      await expect(dialog.getByRole("alert")).toContainText(
        "Couldn't add the roadmap",
      )
      await listRead()
      await expectNoAxeViolations(page, theme)
      sheets.failWith(401)
      await add.click()
      await expect(dialog.getByRole("alert")).toContainText(
        "Your session expired before it could be added. Try again.",
      )
      await expectNoAxeViolations(page, theme)

      await add.click()
      await expect(reconnectButton(page)).toBeFocused()
      await expectNoAxeViolations(page, theme)
      await reconnectButton(page).click()
      const main = page.getByRole("main")
      await expect(
        main.getByText(
          "Community Nursing roadmap was added. It isn't published yet.",
        ),
      ).toBeVisible()
      await expect(
        main.getByRole("heading", { name: "No items yet" }),
      ).toBeVisible()
      // The roadmap's page has no Refresh button: its More says it is reading.
      await expect(moreButton(page)).not.toHaveAttribute("aria-busy", "true")
      await expectNoAxeViolations(page, theme)
    })

    test("disconnecting with changes pending, then the waiting note (STY-025)", async ({
      page,
    }) => {
      const item = "Example card with every column"
      await page.goto("./#/roadmaps/producta")
      await connect(page)
      const main = page.getByRole("main")
      const form = await openEditItemDialog(page, item)
      await form.getByRole("textbox", { name: "Title" }).fill("A clearer card")
      await form.getByRole("button", { name: "Done" }).click()

      await disconnectFromHeader(page)
      const question = page.getByRole("alertdialog")
      await expect(question).toBeVisible()
      await expectNoAxeViolations(page, theme)

      await question
        .getByRole("button", { name: "Keep changes and disconnect" })
        .click()
      await goToList(page)
      await expect(
        main.getByText("Changes to 1 roadmap are waiting"),
      ).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("a co-lead's change to review, in Cymraeg on a phone, by keyboard (STY-026)", async ({
      page,
      sheets,
    }) => {
      await useLanguage(page, "cy")
      await page.setViewportSize({ width: 375, height: 800 })
      await page.goto("./#/roadmaps/producta")
      await connect(page, "Cysylltu â Google")
      const main = page.getByRole("main")
      const productDetails = "Manylion y cynnyrch"
      const editing = await openEditRoadmapDialog(page, { language: "cy" })
      await editing
        .getByRole("textbox", { name: "Gweledigaeth (Saesneg)" })
        .fill("My vision.")
      await editing.getByRole("button", { name: "Gorffen" }).click()
      sheets.coLead("Roadmaps", "ProductA", "Vision", "Their vision.")
      await main.getByRole("button", { name: "Cyhoeddi'r newidiadau" }).click()
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: "Cyhoeddi'r newidiadau" })
        .click()

      const notice = refusal(page, "cy")
      await expect(notice).toBeFocused()
      await expect(notice).toContainText(
        "Mae rhywun arall wedi newid y map trywydd hwn hefyd",
      )
      await expectNoAxeViolations(page, theme, { only: "main" })

      // By keyboard: Tab reaches "Review the changes", and Enter opens the review.
      await page.keyboard.press("Tab")
      await expect(
        notice.getByRole("button", { name: "Adolygu'r newidiadau" }),
      ).toBeFocused()
      await page.keyboard.press("Enter")
      const review = conflictReview(page, "cy")
      await expect(review).toBeVisible()
      // The two values are told apart by their labels, not by colour.
      await expect(review.getByRole("term")).toHaveText([
        "Eich newid",
        "Testun presennol",
      ])
      await expect(review.getByRole("definition")).toHaveText([
        "My vision.",
        "Their vision.",
      ])
      expect(await scrollsSideways(page)).toBe(false)
      // The narrow header's home link fails 2.5.3 in English only (DEF-002), but the
      // review is the page's own content.
      await expectNoAxeViolations(page, theme, { only: "[role=dialog]" })

      // Focus is on the first conflict's first button; Enter keeps it, and the dialog
      // offers to publish.
      await expect(
        review.getByRole("button", {
          name: `Cadw fy un i ${productDetails}: Gweledigaeth (Saesneg)`,
        }),
      ).toBeFocused()
      await page.keyboard.press("Enter")
      await expect(
        review.getByRole("button", { name: "Cyhoeddi'r newidiadau" }),
      ).toBeFocused()
      await page.keyboard.press("Tab")
      await expect(reviewFooterClose(review)).toBeFocused()
      await page.keyboard.press("Enter")
      await expect(review).toHaveCount(0)
      await expect(
        main.getByRole("button", { name: "Cyhoeddi'r newidiadau" }),
      ).toBeFocused()
    })

    test("session warning, then a failed renewal", async ({ page, gis }) => {
      await page.clock.install()
      await page.goto("./")
      await connect(page)
      await expect(roadmapCards(page)).toHaveCount(3)
      await page.clock.fastForward(sessionMs() - SESSION_WARNING_MS)
      const warning = page.getByRole("alertdialog")
      await expect(warning).toBeVisible()
      await expectNoAxeViolations(page, theme)

      gis.respondWith({ type: "popup-blocked" })
      await warning.getByRole("button", { name: "Stay connected" }).click()
      await expect(page.getByRole("main").getByRole("alert")).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("connection failure callout", async ({ page, gis }) => {
      gis.respondWith({ type: "access-denied" })
      await page.goto("./")
      await connect(page)
      await expect(page.getByRole("main").getByRole("alert")).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })

    test("load error", async ({ page, sheets }) => {
      sheets.failWith(403)
      await page.goto("./")
      await connect(page)
      await expect(page.getByRole("alert")).toBeVisible()
      await expectNoAxeViolations(page, theme)
    })
  })
}

// Label in Name (WCAG 2.5.3): the header's home link shows "Roadmaps" below `sm`, so its
// name has to contain it (DEF-002). In English every full-page scan at 375px holds the
// header; the Welsh one is scanned here, in the light theme alone.
test("the header at 375px wide in cy: the home link's name holds what it shows (DEF-002 S1)", async ({
  page,
}) => {
  await useLanguage(page, "cy")
  await useTheme(page, "light")
  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto("./")
  await expect(page.getByRole("banner")).toBeVisible()
  await expectNoAxeViolations(page, "light")
})

// A title long enough to make the removal question's header scroll on the smallest
// pinned screen: the header is then a region named by the title and a stop in the tab
// order (CHO-026 S1). Its copy is the only part a language changes, so in each language,
// in the light theme alone.
for (const language of ["en", "cy"] as const) {
  test(`a removal question whose very long title scrolls its header, at 640×500, in ${language} (CHO-026 S1)`, async ({
    page,
    sheets,
  }) => {
    const title = `Long ${words(80)}`
    await useTheme(page, "light")
    await page.setViewportSize({ width: 640, height: 500 })
    await openWithItems(
      page,
      sheets,
      withItems({ Title: title, Horizon: "Next" }),
      title,
      language,
    )

    const dialog = await askToRemove(page, title, language)

    await expect(dialog.getByRole("region")).toBeFocused()
    await expectNoAxeViolations(page, "light")
  })
}
