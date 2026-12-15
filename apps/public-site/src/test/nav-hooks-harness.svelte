<script lang="ts">
  import { afterNavigate, beforeNavigate, onNavigate } from "$app/navigation"

  interface Props {
    onBefore: (pathname: string) => void
    onNav: (pathname: string) => void
    onAfter: (pathname: string) => void
    onEffectAfter?: (pathname: string) => void
  }

  const { onBefore, onNav, onAfter, onEffectAfter }: Props = $props()

  beforeNavigate((nav) => {
    if (nav.to) onBefore(nav.to.url.pathname)
  })
  onNavigate((nav) => {
    if (nav.to) onNav(nav.to.url.pathname)
  })
  afterNavigate((nav) => {
    if (nav.to) onAfter(nav.to.url.pathname)
  })

  $effect(() => {
    if (!onEffectAfter) return
    afterNavigate((nav) => {
      if (nav.to) onEffectAfter(nav.to.url.pathname)
    })
  })
</script>
