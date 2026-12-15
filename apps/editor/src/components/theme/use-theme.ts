import {
  getThemeContext,
  hasThemeContext,
  type ThemeContextValue,
} from "./theme-context.svelte.ts"

export function useTheme(): ThemeContextValue {
  if (!hasThemeContext()) {
    throw new Error("useTheme requires provideTheme() in an ancestor component")
  }
  return getThemeContext()
}
