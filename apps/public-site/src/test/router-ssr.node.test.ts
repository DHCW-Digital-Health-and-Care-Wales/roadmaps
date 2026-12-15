// @vitest-environment node
import { render } from "svelte/server"
import { afterEach, describe, expect, it } from "vitest"
import { page, resetKitMocks, setTestUrl } from "./kit-mocks.svelte"
import LanguageProbe from "./language-probe.svelte"
import WithLanguage from "./with-language.svelte"

interface JsdomWindow {
  readonly document: Document
  readonly NodeFilter: typeof NodeFilter
  close(): void
}

interface JsdomInstance {
  readonly window: JsdomWindow
}

type JsdomConstructor = new (html: string) => JsdomInstance

function isJsdomConstructor(value: unknown): value is JsdomConstructor {
  return typeof value === "function"
}

async function parseHtml(
  html: string,
  moduleName = "jsdom",
): Promise<JsdomInstance> {
  // jsdom ships no TypeScript declarations and @types/jsdom is not installed.
  const mod: unknown = await import(moduleName)
  if (
    typeof mod !== "object" ||
    mod === null ||
    !("JSDOM" in mod) ||
    !isJsdomConstructor(mod.JSDOM)
  ) {
    throw new Error("jsdom did not export a JSDOM constructor")
  }
  return new mod.JSDOM(html)
}

function stripCommentNodes(
  document: Document,
  root: Node,
  nodeFilter: typeof NodeFilter,
): void {
  const walker = document.createTreeWalker(root, nodeFilter.SHOW_COMMENT)
  const comments: Node[] = []
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    comments.push(node)
  }
  for (const comment of comments) {
    comment.parentNode?.removeChild(comment)
  }
}

afterEach(() => {
  resetKitMocks()
})

describe("SSR / prerender safety", () => {
  it("never reads page.url.search or searchParams during SSR and renders no-js defaults", async () => {
    setTestUrl("http://sveltekit-prerender/product-roadmaps/cy/a/")

    // Mirror SvelteKit 3's `disable_search(url)` during prerendering.
    for (const property of ["search", "searchParams"] as const) {
      Object.defineProperty(page.url, property, {
        configurable: true,
        get() {
          throw new Error(
            `Cannot access url.${property} on a page with prerendering enabled`,
          )
        },
      })
    }

    const { body } = render(WithLanguage, {
      props: { component: LanguageProbe },
    })

    const dom = await parseHtml(body)
    try {
      const { document, NodeFilter } = dom.window
      stripCommentNodes(document, document.body, NodeFilter)

      const byTestId = (id: string) =>
        document.querySelector(`[data-testid="${id}"]`)

      expect(byTestId("route")?.outerHTML).toBe(
        '<p data-testid="route">cy a</p>',
      )
      expect(byTestId("back-to-top")?.outerHTML).toBe(
        '<p data-testid="back-to-top">Nôl i’r brig</p>',
      )
      expect(byTestId("site-state")?.outerHTML).toBe(
        '<p data-testid="site-state">no-js:cards:none:all</p>',
      )
      expect(byTestId("content-fallback")?.outerHTML).toBe(
        '<p data-testid="content-fallback"><span lang="en">Board</span></p>',
      )
      expect(byTestId("content-welsh")?.outerHTML).toBe(
        '<p data-testid="content-welsh">Cymru</p>',
      )
      expect(byTestId("sentence-details")?.outerHTML).toBe(
        '<p data-testid="sentence-details">Beth mae hyn yn ei gwmpasu<span class="sr-only">: <span lang="en">Card title</span></span></p>',
      )
      expect(byTestId("sentence-slot")?.outerHTML).toBe(
        '<p data-testid="sentence-slot">Mae’r holl gynnwys ar gael o dan y <a href="https://example.org/licence">Drwydded Llywodraeth Agored v3.0</a>, oni nodir yn wahanol</p>',
      )
    } finally {
      dom.window.close()
    }
  })
})
