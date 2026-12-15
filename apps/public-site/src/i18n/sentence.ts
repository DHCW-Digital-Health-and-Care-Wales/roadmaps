import type { Snippet } from "svelte"
import type { Language } from "./languages"

/**
 * One piece of a catalogue sentence rendered by `<Sentence>`:
 * - plain text in the page's language,
 * - an English fallback marked with `lang="en"` inside a Welsh sentence,
 * - a screen-reader-only span (`<span class="sr-only">`), or
 * - a caller-provided Svelte snippet (such as an `<a>` or `<time>`).
 */
export type SentencePart =
  | string
  | {
      readonly kind: "marked"
      readonly text: string
      readonly lang?: Language | undefined
    }
  | { readonly kind: "sr-only"; readonly parts: readonly SentencePart[] }
  | { readonly kind: "slot"; readonly snippet: Snippet }

/** An ordered sequence of `SentencePart` items owned by an i18n catalogue entry. */
export type Sentence = readonly SentencePart[]

/**
 * A catalogue sentence with structured parts in it, such as roadmap content or
 * a `<time>` snippet, so the catalogue owns the words and punctuation around
 * them without carrying a runtime i18n library.
 */
export const sentence = (...parts: SentencePart[]): Sentence => parts

/** Marks parts as visually hidden for screen readers (`<span class="sr-only">`). */
export const srOnly = (...parts: SentencePart[]): SentencePart => ({
  kind: "sr-only",
  parts,
})

/** Embeds a Svelte snippet (such as an `<a>` or `<time>`) inside a sentence. */
export const slot = (snippet: Snippet): SentencePart => ({
  kind: "slot",
  snippet,
})
