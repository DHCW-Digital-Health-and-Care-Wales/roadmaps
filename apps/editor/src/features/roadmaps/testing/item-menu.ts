import { screen, waitFor, within } from "@testing-library/react"
import type { UserEvent } from "@testing-library/user-event"
import { expect } from "vitest"

import type { Language } from "@/i18n"

const MORE = { en: "More for", cy: "Rhagor ar gyfer" } as const

/** The **…** of the item titled `title` (STY-316). */
export function itemMenuButton(
  title: string,
  language: Language = "en",
): HTMLElement {
  return screen.getByRole("button", { name: `${MORE[language]} ${title}` })
}

/** Opens the menu of the item titled `title`, and returns it. */
export async function openItemMenu(
  user: UserEvent,
  title: string,
  language?: Language,
): Promise<HTMLElement> {
  await user.click(itemMenuButton(title, language))
  return screen.findByRole("menu")
}

/** What the open menu offers, in order. */
export function menuChoices(): (string | null)[] {
  return within(screen.getByRole("menu"))
    .getAllByRole("menuitem")
    .map(({ textContent }) => textContent)
}

/** Chooses `choice` in the menu of the item titled `title`, and waits for it to close. */
export async function chooseFromItemMenu(
  user: UserEvent,
  title: string,
  choice: string,
  language?: Language,
) {
  const menu = await openItemMenu(user, title, language)
  await user.click(within(menu).getByRole("menuitem", { name: choice }))
  await waitFor(() => {
    expect(menu).not.toBeInTheDocument()
  })
}
