import type { Locator } from "@playwright/test"

/** Gives a family's form a custom colour, opening the section it is typed in (STY-277). */
export async function fillCustomColour(form: Locator, colour: string) {
  const section = form.getByRole("button", { name: "Use a custom colour" })
  if ((await section.getAttribute("aria-expanded")) !== "true") {
    await section.click()
  }
  await form.getByRole("textbox", { name: "Hex colour" }).fill(colour)
}
