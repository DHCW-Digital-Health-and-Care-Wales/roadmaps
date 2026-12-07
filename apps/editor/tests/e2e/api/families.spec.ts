import { SIAN } from "./fixtures/fake-api"
import { expect, test } from "./fixtures/test"

// An Admin's family writes on the API (STY-134 S4): one round trip each through the fake
// API, which refuses a body, key, id or role the contract does not allow. What the page
// shows of each outcome is held by its page test.

test("an Admin adds a family, then renames and recolours it", async ({
  page,
  api,
}) => {
  api.signIn(SIAN)
  await page.goto("./#/dhcw/families")
  const main = page.getByRole("main")

  await main.getByRole("button", { name: "Add a family" }).click()
  const add = main.getByRole("form", { name: "Add a family" })
  await add.getByLabel("Name").fill("Mental Health Services")
  await add.getByLabel("Colour").fill("#a0522d")
  await add.getByRole("button", { name: "Add family" }).click()
  await expect(main.getByRole("status")).toHaveText(
    /Mental Health Services added/,
  )

  await main
    .getByRole("button", { name: "Change Mental Health Services" })
    .click()
  const change = main.getByRole("form", {
    name: "Change Mental Health Services",
  })
  await change.getByLabel("Name").fill("Mental Health")
  await change.getByLabel("Colour").fill("#5b2d8e")
  await change.getByRole("button", { name: "Save changes" }).click()
  await expect(main.getByRole("status")).toHaveText(/Mental Health changed/)

  expect(api.tenants.families.get("dhcw")).toContainEqual({
    id: expect.stringMatching(/^[0-9a-f-]{36}$/) as unknown,
    name: { en: "Mental Health", cy: null },
    colour: "#5b2d8e",
  })
})
