import type { LayoutLoad } from "./$types"

/**
 * Gate pages sit outside any tenant (sign-in and what follows it), drawn in the
 * header-only shell (STY-109 D4).
 */
export const load: LayoutLoad = () => ({ shell: "gate" as const })
