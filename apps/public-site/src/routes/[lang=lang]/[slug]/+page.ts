import { error } from "@sveltejs/kit"
import { supportedLanguages } from "../../../i18n"
import { roadmaps } from "../../../lib/roadmaps"
import type { EntryGenerator, PageLoad } from "./$types"

export const entries: EntryGenerator = () =>
  supportedLanguages.flatMap((lang) =>
    roadmaps.map(({ slug }) => ({ lang, slug })),
  )

export const load: PageLoad = ({ params }) => {
  const roadmap = roadmaps.find((r) => r.slug === params.slug)
  if (!roadmap) {
    error(404, "Not found")
  }
  return { roadmap }
}
