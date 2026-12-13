// vite.config.ts imports this under Node, so it names the files it imports.
import { CONTENT_LICENCE } from "./links.ts"
import type { Roadmap } from "./types.ts"

/** A roadmap's published JSON, `<slug>/roadmap.json`: its data under the content's licence. */
export const roadmapJson = (roadmap: Roadmap): string =>
  `${JSON.stringify({ ...roadmap, licence: CONTENT_LICENCE }, null, 2)}\n`
