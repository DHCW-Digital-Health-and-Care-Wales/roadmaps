import { flushSync } from "svelte"
import { describe, expect, it, vi } from "vitest"

import { renderWithI18n } from "@/test/render-with-i18n"

import { createI18n } from "./create-i18n"
import SvelteI18nProbe from "./svelte-i18n-probe.svelte"

describe("svelte-i18n bridge (setI18nContext, useTranslation, useI18n, useLanguage)", () => {
  it("provides typed t(), reactive language.current, and the i18n instance", async () => {
    const onInstance = vi.fn()
    const { getByTestId, i18n, rerender } = renderWithI18n(SvelteI18nProbe, {
      props: { onInstance },
    })

    expect(onInstance).toHaveBeenCalledWith(i18n)
    expect(getByTestId("lang").textContent).toBe("en")
    expect(getByTestId("label").textContent).toBe("Connect Google")

    await i18n.changeLanguage("cy")
    flushSync()
    expect(getByTestId("lang").textContent).toBe("cy")
    expect(getByTestId("label").textContent).toBe("Cysylltu â Google")

    await rerender({ labelKey: "common.appName" })
    expect(getByTestId("label").textContent).toBe(
      "Golygydd Mapiau Trywydd IGDC",
    )
  })

  it("supports passing a shared pre-created i18n instance via renderWithI18n", () => {
    const shared = createI18n({ language: "cy" })
    const { getByTestId, i18n } = renderWithI18n(SvelteI18nProbe, {
      i18n: shared,
    })

    expect(i18n).toBe(shared)
    expect(getByTestId("lang").textContent).toBe("cy")
    expect(getByTestId("label").textContent).toBe("Cysylltu â Google")
  })
})
