import type { Page } from "@playwright/test"

import { type SeededPerson, expect, signInAs } from "./test"

// A write spec's own roadmap, in Cwm Aur, under a short name new to each attempt, so
// parallel specs and CI's retries never meet it, and DHCW's seeded list stays as the read
// specs read it. It imports nothing that loads the Sheets fakes.

/**
 * A roadmap added by `addRoadmapAs`: its title, the suffix new to this attempt, and its
 * address in Cwm Aur.
 */
export interface AddedRoadmap {
  title: string
  suffix: string
  slug: string
}

/** Signs `person` in at Cwm Aur's list of roadmaps, at a desktop's width. */
async function signInToCwmAur(page: Page, person: SeededPerson): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto("./#/cwm-aur/")
  await signInAs(page, person)
}

/** Waits for the roadmap titled `title` to show on its page. */
async function shown(page: Page, title: string): Promise<void> {
  await expect(
    page.getByRole("main").getByRole("heading", { level: 1, name: title }),
  ).toBeVisible()
}

/**
 * Adds a roadmap named `product` and a suffix new to this attempt, with no family, as
 * `person`, who is assigned the roadmap they add, and lands on its page.
 */
export async function addRoadmapAs(
  page: Page,
  person: SeededPerson,
  product: string,
): Promise<AddedRoadmap> {
  // Letters only after the words: a short name holds no other symbol.
  const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10)
  const title = `${product} ${suffix}`
  await signInToCwmAur(page, person)
  await page
    .getByRole("main")
    .getByRole("button", { name: "Add a roadmap" })
    .first()
    .click()
  const form = page.getByRole("dialog", { name: "Add a roadmap" })
  await form.getByRole("textbox", { name: "Product name" }).fill(title)
  await form.getByRole("button", { name: "Add roadmap" }).click()
  const slug = `${product.toLowerCase().replaceAll(" ", "-")}-${suffix}`
  await expect(page).toHaveURL(new RegExp(`#/cwm-aur/roadmaps/${slug}$`))
  await shown(page, title)
  return { title, suffix, slug }
}

/**
 * Signs `person` in, at Cwm Aur's list, then opens the roadmap `added` on its page, as a
 * co-lead finds a roadmap another has added.
 */
export async function openRoadmapAs(
  page: Page,
  person: SeededPerson,
  { title, slug }: AddedRoadmap,
): Promise<void> {
  await signInToCwmAur(page, person)
  await page.goto(`./#/cwm-aur/roadmaps/${slug}`)
  await shown(page, title)
}

/** Reloads the roadmap's page, read again from the API, and waits for it. */
export async function reloadRoadmap(page: Page, title: string): Promise<void> {
  await page.reload()
  await shown(page, title)
}
