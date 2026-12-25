import type { screen } from "@testing-library/react"
import type { UserEvent } from "@testing-library/user-event"

type Form = Pick<typeof screen, "getByRole" | "getByLabelText">

/** Types a family's colour in its form as a custom one, opening the section it is in. */
export async function typeColour(user: UserEvent, form: Form, colour: string) {
  const section = form.getByRole("button", { name: "Use a custom colour" })
  if (section.getAttribute("aria-expanded") !== "true") {
    await user.click(section)
  }
  const box = form.getByLabelText("Hex colour")
  await user.clear(box)
  await user.type(box, colour)
}
