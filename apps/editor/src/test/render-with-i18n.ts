import { render } from "@testing-library/svelte"
import type { i18n } from "i18next"
import type { Component } from "svelte"

import { createI18n, type Language } from "@/i18n"

import TestI18nHost from "./test-i18n-host.svelte"

export interface RenderWithI18nOptions<Props extends object> {
  /** Component props passed to the rendered Svelte component. */
  props?: Props | undefined
  /** Initial language when creating a fresh i18n instance. Defaults to English. */
  language?: Language | undefined
  /** Existing i18n instance to provide instead of creating a fresh one. */
  i18n?: i18n | undefined
}

/**
 * Renders a Svelte component inside a fresh, isolated i18n context (or a caller-supplied
 * `i18n` instance), returning the Testing Library render result alongside `i18n`.
 */
export function renderWithI18n<
  Props extends object = Record<string, never>,
  Exports extends object = Record<string, never>,
  Bindings extends keyof Props | "" = "",
>(
  Target: Component<Props, Exports, Bindings>,
  {
    props,
    language,
    i18n: provided,
  }: RenderWithI18nOptions<NoInfer<Props>> = {},
) {
  const instance = provided ?? createI18n({ language })
  const hostComponent = Target as unknown as Component<Record<string, unknown>>
  let currentProps: Record<string, unknown> =
    props !== undefined ? { ...(props as Record<string, unknown>) } : {}

  const result = render(TestI18nHost, {
    i18n: instance,
    component: hostComponent,
    componentProps: currentProps,
  })

  return {
    ...result,
    rerender: (nextProps: Partial<Props>) => {
      currentProps = {
        ...currentProps,
        ...(nextProps as Record<string, unknown>),
      }
      return result.rerender({
        i18n: instance,
        component: hostComponent,
        componentProps: currentProps,
      })
    },
    i18n: instance,
  }
}
