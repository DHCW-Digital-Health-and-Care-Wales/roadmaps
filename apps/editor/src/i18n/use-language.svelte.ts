import type { Language } from "./languages"
import { useTranslation } from "./svelte-i18n.svelte.ts"

/**
 * The interface's current language as a reactive `{ readonly current: Language }`.
 * Reading `.current` inside a template, `$derived` or `$effect` updates when the
 * language changes.
 */
export function useLanguage(): { readonly current: Language } {
  const translation = useTranslation()
  return {
    get current() {
      return translation.language
    },
  }
}
