// roadmap-data.ts (via vite.config.ts) and e2e specs import this under Node,
// so it names the file it imports.
import type { Localised } from "./types.ts"

export const REPO_URL =
  "https://github.com/DHCW-Digital-Health-and-Care-Wales/product-roadmaps"
export const FEEDBACK_URL = `${REPO_URL}/issues/new?template=roadmap-feedback.md`

/**
 * The Open Government Licence v3.0, which published roadmap content is under
 * (ADR-017, _The public read_), named and linked in each language. Fixed here and
 * never read from roadmap data, so the footer and every roadmap.json always point
 * to The National Archives.
 */
export const CONTENT_LICENCE = {
  name: {
    en: "Open Government Licence v3.0",
    cy: "Trwydded Llywodraeth Agored v3.0",
  },
  url: {
    en: "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
    cy: "https://www.nationalarchives.gov.uk/doc/open-government-licence-cymraeg/version/3/",
  },
} as const satisfies { name: Localised; url: Localised }
