<script lang="ts">
  import type { i18n } from "i18next"
  import { type Component, untrack } from "svelte"

  import { setI18nContext } from "@/i18n"

  interface Props {
    i18n: i18n
    component: Component<Record<string, unknown>>
    componentProps?: Record<string, unknown> | undefined
  }

  const {
    i18n: instance,
    component: Target,
    componentProps = {},
  }: Props = $props()

  setI18nContext(untrack(() => instance))
</script>

<Target {...componentProps} />
