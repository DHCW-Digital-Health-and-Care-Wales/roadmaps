import { screen, waitFor, within } from "@testing-library/react"
import type userEvent from "@testing-library/user-event"
import { expect } from "vitest"

import { expectOpeningFocus } from "./opening-focus"

type User = ReturnType<typeof userEvent.setup>

// A roadmap's page as STY-052, STY-053, STY-059 and STY-065 shaped it: "Edit product
// details", Refresh and "Unpublish roadmap" (or "Publish roadmap" once the header has
// stuck) in its Manage, a publish someone else's changes stopped reviewed in a dialog,
// opened from its notice at the foot, and "Product details" a disclosure, closed until
// pressed, ending the list of the roadmap's facts. No back link: the header's name
// leads to the list.

/** The page's main region, to query within. */
export function main() {
  return within(screen.getByRole("main"))
}

/** The card, or compact row, of the item titled `title`. */
export function card(title: string): HTMLElement {
  const heading = main().getByRole("heading", { level: 3, name: title })
  const item = heading.closest("li")
  if (!item) throw new Error(`No card for ${title}`)
  return item
}

/**
 * The titles of the items listed under a horizon or section heading, in order. Throws
 * when the heading has no list of items.
 */
export function titlesUnder(heading: string): string[] {
  return within(main().getByRole("list", { name: heading }))
    .getAllByRole("heading", { level: 3 })
    .map(({ textContent }) => textContent)
}

/** Publishes the roadmap's changes by `action` at its foot, confirming it in its question. */
export async function publish(user: User, action = "Publish changes") {
  await user.click(main().getByRole("button", { name: action }))
  await user.click(
    within(screen.getByRole("alertdialog")).getByRole("button", {
      name: action,
    }),
  )
}

/** Goes back to the roadmap list by the header's name, its home link (STY-059 D3). */
export async function goToList(user: User) {
  await user.click(
    within(screen.getByRole("banner")).getByRole("link", {
      name: /(home|hafan)$/,
    }),
  )
}

/** The header's Manage, which opens the menu. */
export function manageButton(): HTMLElement {
  return main().getByRole("button", { name: "Manage" })
}

/** Opens Manage and returns its menu, once it is open. */
export async function openManage(user: User): Promise<HTMLElement> {
  await user.click(manageButton())
  return screen.findByRole("menu")
}

/** Opens Manage and chooses `item`, then waits for the menu to close. */
export async function chooseFromManage(user: User, item: string | RegExp) {
  const menu = await openManage(user)
  await user.click(within(menu).getByRole("menuitem", { name: item }))
  await waitFor(() => {
    expect(menu).not.toBeInTheDocument()
  })
}

/** Reads the roadmap's page again, from Manage. */
export async function refreshRoadmap(user: User) {
  await chooseFromManage(user, "Refresh")
}

const REFUSAL_TITLE =
  /Someone else has changed this roadmap too|Some changes couldn't be kept/

/** The notice at the foot saying a publish was refused, once it shows. */
export function findRefusal(): Promise<HTMLElement> {
  return waitFor(() => {
    const refusal = main()
      .getAllByRole("alert")
      .find((alert) => REFUSAL_TITLE.test(alert.textContent))
    if (!refusal) throw new Error("No refusal notice")
    return refusal
  })
}

/**
 * Opens the review from the refusal notice's "Review the changes" and returns it, once
 * focus is on its first Keep mine (or what stands for it).
 */
export async function openConflictReview(user: User): Promise<HTMLElement> {
  const refusal = await findRefusal()
  await user.click(
    within(refusal).getByRole("button", { name: "Review the changes" }),
  )
  const review = await screen.findByRole("dialog", {
    name: "Someone else has changed this roadmap too",
  })
  const [first] = within(review).getAllByRole("button")
  if (first) await expectOpeningFocus(() => first)
  return review
}

/**
 * The review's Close in its foot. A dialog's corner close button is named "Close" too
 * (STY-068), so the two are told apart by their slots.
 */
export function reviewFooterClose(review: HTMLElement): HTMLElement {
  const close = within(review)
    .getAllByRole("button", { name: "Close" })
    .find((button) => button.dataset.slot === "dialog-close")
  if (!close) throw new Error("The review has no Close in its foot")
  return close
}

/** Closes the review with its Close, then waits for it to leave the page. */
export async function closeConflictReview(user: User, review: HTMLElement) {
  await user.click(reviewFooterClose(review))
  await waitFor(() => {
    expect(review).not.toBeInTheDocument()
  })
}

/** "Product details", once the roadmap has been read. */
function findProductDetails(): Promise<HTMLElement> {
  return screen.findByRole("region", {
    name: /^(Product details|Manylion y cynnyrch)$/,
  })
}

/**
 * Opens "Product details" by its disclosure, unless it is open already, and returns
 * it, its fields shown.
 */
export async function openProductDetails(user: User): Promise<HTMLElement> {
  const region = await findProductDetails()
  const disclosure = within(region).getByRole("button", {
    name: /^(Product details|Manylion y cynnyrch)$/,
  })
  if (disclosure.getAttribute("aria-expanded") !== "true") {
    await user.click(disclosure)
  }
  return region
}

const FACTS = { name: /^(Roadmap details|Manylion y map trywydd)$/ }

/** The roadmap's facts under its title, in the list "Roadmap details" (STY-065 S2). */
export function roadmapFacts(): HTMLElement {
  return main().getByRole("list", FACTS)
}

/** The roadmap's facts, once the roadmap has been read. */
export function findRoadmapFacts(): Promise<HTMLElement> {
  return main().findByRole("list", FACTS)
}

/** What the opened product details show under `term`, or null when it has no such field. */
export function productDetailsField(
  details: HTMLElement,
  term: string,
): Element | null {
  return (
    within(details).queryByText(term, { selector: "dt" })?.nextElementSibling ??
    null
  )
}
