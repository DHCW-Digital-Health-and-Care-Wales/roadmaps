export {
  provideLanguage,
  useLanguage,
  useStrings,
} from "./language-context.svelte"
export { resolveLanguage, storeLanguagePreference } from "./language-preference"
export {
  defaultLanguage,
  languageEndonyms,
  supportedLanguages,
  type Language,
} from "./languages"
export { localise, localiseMarked, resolve } from "./localised"
export {
  sentence,
  slot,
  srOnly,
  type Sentence,
  type SentencePart,
} from "./sentence"
export { catalogues, type Strings } from "./strings"
