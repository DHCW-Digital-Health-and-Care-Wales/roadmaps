import { supportedLanguages } from "../../../i18n"
import type { EntryGenerator } from "./$types"

export const entries: EntryGenerator = () =>
  supportedLanguages.map((lang) => ({ lang }))
