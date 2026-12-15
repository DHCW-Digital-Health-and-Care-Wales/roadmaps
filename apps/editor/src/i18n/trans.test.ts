import type { ParseKeys } from "i18next"
import { createRawSnippet, flushSync } from "svelte"
import { describe, expect, it } from "vitest"

import { renderWithI18n } from "@/test/render-with-i18n"

import { Trans, type Language } from "./index"
import { interpolateTransSegment, tokeniseTransMessage } from "./trans-tokens"
import { createI18n } from "./create-i18n"

/** Builds a self-closing `Snippet<[]>` rendering `<span data-tag={tag}>{text}</span>`. */
function spanSnippet(tag: string, text: string, lang?: string) {
  return createRawSnippet(() => ({
    render: () => {
      const langAttr = lang ? ` lang="${lang}"` : ""
      return `<span data-tag="${tag}"${langAttr}>${text}</span>`
    },
  }))
}

/** Builds a paired `Snippet<[string]>` rendering `<strong class="emph">{text}</strong>`. */
function strongSnippet(className: string) {
  return createRawSnippet<[string]>((getText) => ({
    render: () => `<strong class="${className}"></strong>`,
    setup: (element) => {
      const update = () => {
        element.textContent = getText()
      }
      update()
      return () => undefined
    },
  }))
}

describe("Trans", () => {
  it("renders self-closing catalogue tags and values without stray whitespace", () => {
    const { container } = renderWithI18n(Trans, {
      props: {
        i18nKey: "members.notice.removed",
        values: { name: "Alex Lead" },
        organisation: spanSnippet("organisation", "DHCW"),
      },
    })

    expect(container.textContent).toBe("Removed Alex Lead from DHCW.")
    const org = container.querySelector('[data-tag="organisation"]')
    expect(org).not.toBeNull()
    expect(org?.textContent).toBe("DHCW")
  })

  it("marks only the embedded content inside quotes without extra spaces", () => {
    const { container } = renderWithI18n(Trans, {
      language: "cy",
      props: {
        i18nKey: "roadmaps.edit.removal.title",
        title: spanSnippet("title", "First item", "en"),
      },
    })

    const markup = container.innerHTML.replaceAll("<!---->", "")
    expect(markup).toBe(
      'Tynnu “<span data-tag="title" lang="en">First item</span>”?',
    )
    expect(container.textContent).toBe("Tynnu “First item”?")
  })

  it("supports every self-closing tag used across the catalogues", () => {
    const cases: readonly {
      readonly i18nKey: ParseKeys
      readonly snippet: Record<string, ReturnType<typeof spanSnippet>>
      readonly expected: string
    }[] = [
      {
        i18nKey: "roadmaps.navigation.changed",
        snippet: { name: spanSnippet("name", "Portal") },
        expected: "Portal, unpublished changes",
      },
      {
        i18nKey: "roadmaps.publish.notice.notListed.family",
        snippet: { names: spanSnippet("names", "Primary care") },
        expected: "Family: Primary care",
      },
      {
        i18nKey: "members.manage.assignments.failedAssign",
        snippet: { roadmap: spanSnippet("roadmap", "NHS Wales App") },
        expected: "We couldn't assign NHS Wales App. Try again.",
      },
      {
        i18nKey: "members.manage.assignments.assigned",
        snippet: { roadmaps: spanSnippet("roadmaps", "App, Portal") },
        expected: "Assigned: App, Portal.",
      },
      {
        i18nKey: "roadmaps.publish.notice.refused.targetLead",
        snippet: { subject: spanSnippet("subject", "Item 1") },
        expected: "Item 1:",
      },
      {
        i18nKey: "roadmaps.publish.notice.refused.removal.welsh",
        snippet: { welsh: spanSnippet("welsh", "Teitl") },
        expected: "In Welsh: Teitl",
      },
    ]

    for (const entry of cases) {
      const { container, unmount } = renderWithI18n(Trans, {
        props: {
          i18nKey: entry.i18nKey,
          ...entry.snippet,
        },
      })
      expect(container.textContent).toBe(entry.expected)
      unmount()
    }
  })

  it("renders paired <strong> tags via custom snippet and via default fallback", () => {
    const custom = renderWithI18n(Trans, {
      props: {
        i18nKey: "members.summary",
        values: { members: "3 members", roles: "1 Admin, 2 Viewers" },
        strong: strongSnippet("text-foreground"),
      },
    })

    const strongEl = custom.container.querySelector("strong.text-foreground")
    expect(strongEl?.textContent).toBe("3 members")
    expect(custom.container.textContent).toBe("3 members · 1 Admin, 2 Viewers")
    custom.unmount()

    const fallback = renderWithI18n(Trans, {
      props: {
        i18nKey: "roadmaps.assignedLeads.viewOnly.none",
      },
    })
    const fallbackStrong = fallback.container.querySelector("strong")
    expect(fallbackStrong?.textContent).toBe("View only")
    expect(fallback.container.textContent).toBe(
      "View only — no product leads are assigned yet. Ask an admin to assign a lead.",
    )
  })

  it.each<[Language, number, string]>([
    ["en", 1, "Tag: Clinical"],
    ["en", 2, "Tags: Clinical, Patient"],
    ["cy", 0, "Tagiau: Dim"],
    ["cy", 1, "Tag: Clinigol"],
    ["cy", 2, "Tagiau: A, B"],
    ["cy", 3, "Tagiau: A, B, C"],
    ["cy", 6, "Tagiau: 6"],
    ["cy", 10, "Tagiau: 10"],
  ])("selects the %s plural form for count %i", (language, count, expected) => {
    const namesText = expected.slice(expected.indexOf(": ") + 2)
    const { container } = renderWithI18n(Trans, {
      language,
      props: {
        i18nKey: "roadmaps.publish.notice.notListed.tags",
        count,
        names: spanSnippet("names", namesText),
      },
    })

    expect(container.textContent).toBe(expected)
  })

  it.each<[number, string]>([
    [0, "Dim mapiau trywydd"],
    [1, "1 map trywydd"],
    [2, "2 fap trywydd"],
    [3, "3 map trywydd"],
    [6, "6 map trywydd"],
    [10, "10 o fapiau trywydd"],
  ])(
    "handles all 6 Welsh CLDR plural forms for count %i",
    (count, expected) => {
      const { container } = renderWithI18n(Trans, {
        language: "cy",
        props: {
          i18nKey: "roadmaps.count",
          count,
        },
      })

      expect(container.textContent).toBe(expected)
    },
  )

  it("updates reactively when i18n.changeLanguage is called", async () => {
    const { container, i18n } = renderWithI18n(Trans, {
      props: {
        i18nKey: "members.notice.removed",
        values: { name: "Alex" },
        organisation: spanSnippet("organisation", "DHCW"),
      },
    })
    expect(container.textContent).toBe("Removed Alex from DHCW.")

    await i18n.changeLanguage("cy")
    flushSync()

    expect(container.textContent).toBe("Wedi tynnu Alex o DHCW.")
    expect(
      container.querySelector('[data-tag="organisation"]')?.textContent,
    ).toBe("DHCW")
  })

  it("escapes raw HTML, fake Trans tags, placeholders and $t() inside values as plain text", () => {
    const hostile =
      '<img src=x onerror="alert(1)"> <strong>Sam</strong> <organisation /> {{x}} $t(common.appName)'
    const { container } = renderWithI18n(Trans, {
      props: {
        i18nKey: "members.notice.removed",
        values: { name: hostile, x: "LEAKED" },
        organisation: spanSnippet("organisation", "DHCW"),
      },
    })

    // Zero injected HTML elements or forged <Trans> snippets.
    expect(container.querySelector("img")).toBeNull()
    expect(container.querySelector("strong")).toBeNull()
    expect(
      container.querySelectorAll('[data-tag="organisation"]'),
    ).toHaveLength(1)
    expect(container.textContent).toBe(`Removed ${hostile} from DHCW.`)
  })

  it("ignores self-closing tag names that match Object.prototype properties", () => {
    const instance = createI18n({ language: "en" })
    instance.addResource(
      "en",
      "translation",
      "test.prototypeTag",
      "Before <toString /><constructor /> after",
    )

    const { container } = renderWithI18n(Trans, {
      i18n: instance,
      props: {
        i18nKey: "test.prototypeTag" as ParseKeys,
      },
    })

    expect(container.textContent).toBe("Before  after")
  })
})

describe("tokeniseTransMessage & interpolateTransSegment", () => {
  it("resolves template $t() nesting without letting values inject $t()", () => {
    const instance = createI18n({ language: "en" })
    const template =
      'Summary: $t(roadmaps.count, {"count": {{total}} }) for {{name}}'
    const tokens = tokeniseTransMessage(template, (segment) =>
      interpolateTransSegment(instance, "en", segment, {
        total: 1000,
        name: "$t(common.appName) <script>",
      }),
    )

    expect(tokens).toEqual([
      {
        kind: "text",
        text: "Summary: 1,000 roadmaps for $t(common.appName) <script>",
      },
    ])
  })

  it("interpolates nested $t() templates strictly once so values cannot trigger double-interpolation", () => {
    const instance = createI18n({ language: "en" })
    instance.addResource("en", "translation", "test.nested", "Hello {{name}}")
    const template = "Greeting: $t(test.nested) / {{extra}}"
    const tokens = tokeniseTransMessage(template, (segment) =>
      interpolateTransSegment(instance, "en", segment, {
        name: "{{secret}}",
        extra: "\uE0000\uE0010\uE0000\uE001",
        secret: "LEAKED",
      }),
    )

    expect(tokens).toEqual([
      {
        kind: "text",
        text: "Greeting: Hello {{secret}} / \uE0000\uE0010\uE0000\uE001",
      },
    ])
  })
})
