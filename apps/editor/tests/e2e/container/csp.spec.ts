import { expect, test, type Page } from "@playwright/test"

// The editor as the production image serves it (STY-118 S1, D6, D9): the strict CSP, with
// Trusted Types trialled report-only, refuses nothing the signed-out editor loads, in
// light or dark, and the theme applies before first paint. Signed-in screens are held to
// the same policy by the full-stack suite against the image (CHO-070 D2), and trialled in
// `dev` (STY-126) and `pre-prod` (STY-122), before CHO-069 enforces Trusted Types.
// Nothing is faked here, so it takes Playwright's own `test`, not the fakes' fixtures:
// the image under test answers every request (`pnpm editor:test:e2e:container`, against
// the container `apps/api/scripts/api.sh image-smoke` runs, or `CONTAINER_URL`'s).

interface Violation {
  readonly directive: string
  readonly blocked: string
  readonly disposition: string
}

interface Recorded {
  readonly violations: Violation[]
  /** Whether `<html>` was dark when the parser first created `<body>`, before paint. */
  darkBeforeBody: boolean | null
}

declare global {
  interface Window {
    __recorded: Recorded
  }
}

/** Records every CSP and Trusted Types violation, enforced or reported, from the start. */
async function recordFromTheStart(page: Page, storedTheme?: "dark") {
  await page.addInitScript((theme: string) => {
    if (theme) localStorage.setItem("roadmaps.theme", theme)
    const recorded: Recorded = { violations: [], darkBeforeBody: null }
    window.__recorded = recorded
    document.addEventListener("securitypolicyviolation", (event) => {
      recorded.violations.push({
        directive: event.effectiveDirective,
        blocked: event.blockedURI,
        disposition: event.disposition,
      })
    })
    new MutationObserver((_mutations, observer) => {
      // None until the parser reaches `<body>`.
      if (document.querySelector("body")) {
        recorded.darkBeforeBody =
          document.documentElement.classList.contains("dark")
        observer.disconnect()
      }
    }).observe(document, { childList: true, subtree: true })
  }, storedTheme ?? "")
}

const recorded = (page: Page) => page.evaluate(() => window.__recorded)

for (const theme of ["light", "dark"] as const) {
  test(`the signed-out editor boots in ${theme} with no CSP or Trusted Types violation (S1)`, async ({
    page,
  }) => {
    await recordFromTheStart(page, theme === "dark" ? "dark" : undefined)
    const failed: string[] = []
    page.on("response", (response) => {
      const path = new URL(response.url()).pathname
      // Signed out, the session check is refused; nothing else is.
      if (response.status() >= 400 && path !== "/api/v1/me") {
        failed.push(`${String(response.status())} ${path}`)
      }
    })
    page.on("requestfailed", (request) =>
      failed.push(`failed ${request.url()}`),
    )
    const me = page.waitForResponse((r) => r.url().endsWith("/api/v1/me"))
    const providers = page.waitForResponse((r) =>
      r.url().endsWith("/api/v1/auth/providers"),
    )

    const served = await page.goto("./")
    const directives = served
      ?.headers()
      ["content-security-policy"]?.split(";")
      .map((directive) => directive.trim())

    expect(directives).toContain("script-src 'self'")
    expect(directives).toContain("style-src 'self'")
    expect(served?.headers()["content-security-policy-report-only"]).toBe(
      "require-trusted-types-for 'script'",
    )
    expect((await me).status()).toBe(401)
    expect(await (await providers).json()).toEqual({
      providers: [{ id: "google", allowedEmailDomains: ["wales.nhs.uk"] }],
    })
    await expect(
      page.getByRole("button", { name: "Sign in with Google" }),
    ).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    const { violations, darkBeforeBody } = await recorded(page)
    expect(violations).toEqual([])
    expect(darkBeforeBody).toBe(theme === "dark")
    await expect(page.locator("html")).toHaveClass(
      theme === "dark" ? /\bdark\b/ : /^(?!.*\bdark\b)/,
    )
    expect(failed).toEqual([])
  })
}

test("the policy refuses inline scripts and styles and reports Trusted Types sinks", async ({
  page,
}) => {
  await recordFromTheStart(page)
  await page.goto("./")
  await expect(
    page.getByRole("button", { name: "Sign in with Google" }),
  ).toBeVisible()

  await page.evaluate(() => {
    const script = document.createElement("script")
    script.textContent = "window.__inline = true"
    document.head.append(script)
    const style = document.createElement("style")
    style.textContent = "body { --inline-style: 1 }"
    document.head.append(style)
    const styled = document.createElement("div")
    styled.id = "csp-inline-attr-probe"
    styled.setAttribute("style", "--inline-attr: 1")
    document.body.append(styled)
    document.createElement("div").innerHTML = "<b>x</b>"
  })

  await expect
    .poll(async () =>
      (await recorded(page)).violations.map(
        ({ directive, disposition }) => `${directive} ${disposition}`,
      ),
    )
    // The script's text and the `innerHTML` are each a Trusted Types sink, reported; the
    // inline script, `<style>` element and `style` attribute are refused.
    .toEqual([
      "require-trusted-types-for report",
      "script-src-elem enforce",
      "style-src-elem enforce",
      "style-src-attr enforce",
      "require-trusted-types-for report",
    ])
  expect(await page.evaluate(() => "__inline" in window)).toBe(false)
  expect(
    await page.evaluate(() => {
      const probe = document.getElementById("csp-inline-attr-probe")
      return {
        inlineStyle: getComputedStyle(document.body)
          .getPropertyValue("--inline-style")
          .trim(),
        inlineAttr: probe
          ? getComputedStyle(probe).getPropertyValue("--inline-attr").trim()
          : null,
      }
    }),
  ).toEqual({ inlineStyle: "", inlineAttr: "" })
})
