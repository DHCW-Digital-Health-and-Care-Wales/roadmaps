import { CONTENT_LICENCE } from "./links"
import type { Roadmap } from "./types"

/** A roadmap's published JSON, `<slug>/roadmap.json`: its data under the content's licence. */
export const roadmapJson = (roadmap: Roadmap): string =>
  `${JSON.stringify({ ...roadmap, licence: CONTENT_LICENCE }, null, 2)}\n`
