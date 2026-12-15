import type { Plugin } from "vite"

const ROOT_COMPONENT_SUFFIX = "@sveltejs/kit/src/runtime/components/root.svelte"
const ANNOUNCER_STYLE =
  /(<div\b[^>]*\bid="svelte-announcer"[^>]*?)\s+style="[^"]*"/

/**
 * Replaces SvelteKit's inline `style="..."` on `#svelte-announcer` with Tailwind's
 * `class="sr-only"` so booting the app under strict CSP (`style-src 'self'`, STY-118)
 * emits zero `style-src-attr` violations while keeping route announcements visually hidden.
 */
export function cspSafeAnnouncerPlugin(): Plugin {
  return {
    name: "csp-safe-announcer",
    enforce: "pre",
    transform(code, id) {
      const normalized = id.replace(/\\/g, "/").split("?")[0] ?? ""
      if (!normalized.endsWith(ROOT_COMPONENT_SUFFIX)) return null
      if (!ANNOUNCER_STYLE.test(code)) {
        throw new Error(
          `csp-safe-announcer: expected inline style on #svelte-announcer in ${normalized}`,
        )
      }
      return {
        code: code.replace(ANNOUNCER_STYLE, '$1 class="sr-only"'),
        map: null,
      }
    },
  }
}
