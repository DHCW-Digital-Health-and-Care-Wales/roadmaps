import { defineParams } from "@sveltejs/kit/params"
import { isLanguage, type Language } from "../i18n/languages.ts"

/**
 * SvelteKit 3 route parameter matchers (`src/params/index.ts`).
 * Narrows `[lang=lang]` route params directly to `Language` (`"cy" | "en"`).
 */
export const params = defineParams({
  lang: (param): Language | undefined =>
    isLanguage(param) ? param : undefined,
})
