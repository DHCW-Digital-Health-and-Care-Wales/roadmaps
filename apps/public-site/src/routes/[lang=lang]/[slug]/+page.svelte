<script lang="ts">
  import PageHead from "../../../components/page-head.svelte"
  import { useLanguage } from "../../../i18n"
  import { organisationsWithWork } from "../../../lib/roadmap-helpers"
  import { roadmaps } from "../../../lib/roadmaps"
  import { useSiteState } from "../../../lib/router.svelte"
  import { roadmapPageMeta } from "../../../lib/site-meta"
  import RoadmapPage from "../../../pages/roadmap-page.svelte"
  import type { PageProps } from "./$types"

  const { data }: PageProps = $props()
  const language = useLanguage()
  const site = useSiteState()
  const organisations = organisationsWithWork(roadmaps)
  const meta = $derived(roadmapPageMeta(language.lang, data.roadmap))
</script>

<PageHead {meta} />
<RoadmapPage
  roadmap={data.roadmap}
  view={site.view}
  filter={site.filter}
  {organisations}
/>
