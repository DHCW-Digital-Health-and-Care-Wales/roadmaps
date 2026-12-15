// @vitest-environment node
import { render } from "svelte/server"
import { afterEach, describe, expect, it } from "vitest"
import { page, resetKitMocks, setTestUrl } from "./kit-mocks.svelte"
import LanguageProbe from "./language-probe.svelte"
import WithLanguage from "./with-language.svelte"

afterEach(() => {
  resetKitMocks()
})

describe("SSR / prerender safety", () => {
  it("never reads page.url.search or searchParams during SSR and renders no-js defaults", () => {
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
    const html = body.replace(/<!--[\s\S]*?-->/g, "")

    expect(html).toContain('<p data-testid="route">cy a</p>')
    expect(html).toContain('<p data-testid="back-to-top">Nôl i’r brig</p>')
    expect(html).toContain(
      '<p data-testid="site-state">no-js:cards:none:all</p>',
    )
    expect(html).toContain(
      '<p data-testid="content-fallback"><span lang="en">Board</span></p>',
    )
    expect(html).toContain('<p data-testid="content-welsh">Cymru</p>')
    expect(html).toContain(
      '<p data-testid="sentence-details">Beth mae hyn yn ei gwmpasu<span class="sr-only">: <span lang="en">Card title</span></span></p>',
    )
    expect(html).toContain(
      '<p data-testid="sentence-slot">Mae’r holl gynnwys ar gael o dan y <a href="https://example.org/licence">Drwydded Llywodraeth Agored v3.0</a>, oni nodir yn wahanol</p>',
    )
  })
})
