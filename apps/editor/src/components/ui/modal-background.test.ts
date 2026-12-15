import { afterEach, describe, expect, it } from "vitest"

import { hideModalBackground } from "./modal-background"

describe("hideModalBackground", () => {
  const cleanups: (() => void)[] = []

  afterEach(() => {
    while (cleanups.length > 0) {
      cleanups.pop()?.()
    }
    document.body.innerHTML = ""
  })

  function mountModal(id = "modal"): HTMLElement {
    const modal = document.createElement("div")
    modal.id = id
    modal.setAttribute("role", "dialog")
    document.body.append(modal)
    const cleanup = hideModalBackground(modal)
    if (cleanup) cleanups.push(cleanup)
    return modal
  }

  it("hides siblings of #root, <header> and <main> while keeping [aria-live] regions and their ancestors exposed", () => {
    document.body.innerHTML = `
      <div id="sibling-outside">Outside</div>
      <div id="root">
        <div id="shell">
          <div id="polite-region" aria-live="polite"></div>
          <div id="assertive-region" aria-live="assertive"></div>
          <div id="page-column">
            <header id="header">
              <a href="#/">Home</a>
              <span id="status-region" role="status">Connected</span>
            </header>
            <main id="main">
              <div id="alert-region" role="alert">Error</div>
              <button type="button">Edit</button>
            </main>
            <footer id="footer">Footer</footer>
          </div>
        </div>
      </div>
      <div id="svelte-announcer" aria-live="assertive"></div>
      <script id="inline-script"></script>
      <style id="inline-style"></style>
    `

    const modal = mountModal()

    // Non-live-region siblings at body level and inside #root (including <header>/<main>
    // containing page-local role="status" / role="alert") are hidden.
    expect(document.getElementById("sibling-outside")).toHaveAttribute(
      "aria-hidden",
      "true",
    )
    expect(document.getElementById("page-column")).toHaveAttribute(
      "aria-hidden",
      "true",
    )
    expect(
      document.getElementById("header")?.closest('[aria-hidden="true"]'),
    ).not.toBeNull()
    expect(
      document.getElementById("main")?.closest('[aria-hidden="true"]'),
    ).not.toBeNull()

    // Ignored tags are never marked aria-hidden.
    expect(document.getElementById("inline-script")).not.toHaveAttribute(
      "aria-hidden",
    )
    expect(document.getElementById("inline-style")).not.toHaveAttribute(
      "aria-hidden",
    )

    // The modal and every explicit [aria-live] region plus their ancestors remain exposed.
    for (const id of [
      "modal",
      "root",
      "shell",
      "polite-region",
      "assertive-region",
      "svelte-announcer",
    ]) {
      const el = document.getElementById(id)
      expect(el).not.toBeNull()
      expect(el).not.toHaveAttribute("aria-hidden", "true")
      expect(el?.closest('[aria-hidden="true"]')).toBeNull()
    }
    expect(modal).not.toHaveAttribute("aria-hidden")

    // Closing restores every aria-hidden attribute we set.
    cleanups.pop()?.()
    expect(document.getElementById("sibling-outside")).not.toHaveAttribute(
      "aria-hidden",
    )
    expect(document.getElementById("page-column")).not.toHaveAttribute(
      "aria-hidden",
    )
  })

  it("hides elements with aria-live='off' (including role='status' overridden to off)", () => {
    document.body.innerHTML = `
      <div id="root">
        <div id="off-region" aria-live="off">Muted</div>
        <div id="status-off" role="status" aria-live="OFF">Muted status</div>
        <div id="polite-region" aria-live="polite">Active</div>
      </div>
    `

    mountModal()

    expect(document.getElementById("off-region")).toHaveAttribute(
      "aria-hidden",
      "true",
    )
    expect(document.getElementById("status-off")).toHaveAttribute(
      "aria-hidden",
      "true",
    )
    expect(document.getElementById("polite-region")).not.toHaveAttribute(
      "aria-hidden",
    )
  })

  it("preserves pre-existing aria-hidden='true' and aria-hidden='false' attributes on close", () => {
    document.body.innerHTML = `
      <div id="root">
        <div id="already-hidden" aria-hidden="true">
          <span id="nested-hidden-live" role="status">Hidden status</span>
        </div>
        <div id="explicit-false" aria-hidden="false">Visible</div>
        <div id="plain">Plain</div>
        <div id="live" aria-live="polite">Announcement</div>
      </div>
    `

    mountModal()

    // Externally hidden subtree stays aria-hidden="true" and is not unhidden.
    expect(document.getElementById("already-hidden")).toHaveAttribute(
      "aria-hidden",
      "true",
    )
    expect(document.getElementById("explicit-false")).toHaveAttribute(
      "aria-hidden",
      "true",
    )
    expect(document.getElementById("plain")).toHaveAttribute(
      "aria-hidden",
      "true",
    )

    cleanups.pop()?.()

    expect(document.getElementById("already-hidden")).toHaveAttribute(
      "aria-hidden",
      "true",
    )
    expect(document.getElementById("explicit-false")).toHaveAttribute(
      "aria-hidden",
      "false",
    )
    expect(document.getElementById("plain")).not.toHaveAttribute("aria-hidden")
  })

  it("handles stacked modals and restores cleanly as inner and outer modals close", () => {
    document.body.innerHTML = `
      <div id="root">
        <main id="main">Page content</main>
        <div id="live" aria-live="polite">Live</div>
      </div>
    `

    const outer = mountModal("outer-modal")
    const inner = mountModal("inner-modal")

    expect(outer).not.toHaveAttribute("aria-hidden")
    expect(inner).not.toHaveAttribute("aria-hidden")
    expect(document.getElementById("main")).toHaveAttribute(
      "aria-hidden",
      "true",
    )
    expect(
      document.getElementById("live")?.closest('[aria-hidden="true"]'),
    ).toBeNull()

    // Close inner modal: background stays hidden for outer modal.
    cleanups.pop()?.()
    inner.remove()
    expect(outer).not.toHaveAttribute("aria-hidden")
    expect(document.getElementById("main")).toHaveAttribute(
      "aria-hidden",
      "true",
    )
    expect(
      document.getElementById("live")?.closest('[aria-hidden="true"]'),
    ).toBeNull()

    // Close outer modal: everything is restored.
    cleanups.pop()?.()
    outer.remove()
    expect(document.getElementById("main")).not.toHaveAttribute("aria-hidden")
  })

  it("exposes live regions mounted dynamically inside a hidden subtree while a modal is open", async () => {
    document.body.innerHTML = `
      <div id="root">
        <main id="main">
          <section id="content">Content</section>
        </main>
      </div>
    `

    mountModal()

    const root = document.getElementById("root")
    const main = document.getElementById("main")
    const content = document.getElementById("content")
    expect(root).toHaveAttribute("aria-hidden", "true")

    const dynamicLive = document.createElement("div")
    dynamicLive.setAttribute("aria-live", "polite")
    dynamicLive.textContent = "Saved"
    main?.append(dynamicLive)

    await Promise.resolve()

    expect(dynamicLive.closest('[aria-hidden="true"]')).toBeNull()
    expect(root).not.toHaveAttribute("aria-hidden")
    expect(main).not.toHaveAttribute("aria-hidden")
    expect(content).toHaveAttribute("aria-hidden", "true")

    cleanups.pop()?.()
    expect(content).not.toHaveAttribute("aria-hidden")
  })
})
