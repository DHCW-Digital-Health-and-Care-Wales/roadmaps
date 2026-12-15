import { createContext } from "svelte"

import {
  applyTheme,
  readThemePreference,
  storeThemePreference,
  type Theme,
} from "./theme-preference"

export interface ThemeContextValue {
  readonly theme: Theme
  readonly setTheme: (theme: Theme) => void
}

const [getThemeContext, setThemeContext, hasThemeContext] =
  createContext<ThemeContextValue>()

/**
 * Owns the light/dark theme (ADR-005). `public/theme-init.js` applies the stored theme
 * before first paint; this keeps the document in step with later changes and remembers them.
 */
export function provideTheme(): ThemeContextValue {
  let theme = $state<Theme>(readThemePreference())

  $effect.pre(() => {
    applyTheme(theme)
  })

  return setThemeContext({
    get theme() {
      return theme
    },
    setTheme(next: Theme) {
      storeThemePreference(next)
      theme = next
    },
  })
}

/** Provided by `provideTheme()`; read it through `useTheme()`. */
export { getThemeContext, hasThemeContext }
