<script lang="ts">
  import { X, type LucideIcon } from "@lucide/svelte"
  import type { Snippet } from "svelte"
  import type { HTMLAttributes } from "svelte/elements"

  import {
    Alert,
    AlertAction,
    AlertContent,
    AlertDescription,
    AlertTitle,
    type AlertVariant,
  } from "@/components/ui/alert"
  import { Button } from "@/components/ui/button"
  import { useTranslation } from "@/i18n"

  export type DismissibleNoticeProps = Omit<
    HTMLAttributes<HTMLDivElement>,
    "title" | "class"
  > & {
    variant: AlertVariant
    Icon: LucideIcon
    title?: string | Snippet | undefined
    /** The notice's text. */
    children?: Snippet
    /** A control that acts on what the notice says, beside its text. */
    action?: Snippet | undefined
    /** Leave out for a notice that stays until what it asks for is done. */
    onDismiss?: (() => void) | undefined
    class?: string | undefined
    ref?: HTMLDivElement | null
  }

  /**
   * A page notice (the copywriter's pattern): a callout with its icon, an optional title,
   * its text, an optional `action` and, given `onDismiss`, a button that dismisses it.
   * Its `role` defaults to the alert's; a caller passes anything else, such as a dwell's
   * handlers, through.
   */
  let {
    variant,
    Icon,
    title,
    children,
    action,
    onDismiss,
    class: className,
    ref = $bindable(null),
    ...restProps
  }: DismissibleNoticeProps = $props()

  const { t } = useTranslation()
</script>

<Alert bind:ref {variant} class={className} {...restProps}>
  <Icon aria-hidden="true" /><AlertContent>
    {#if title}<AlertTitle>
        {#if typeof title === "string"}{title}{:else}{@render title()}{/if}
      </AlertTitle>{/if}<AlertDescription>
      {@render children?.()}
    </AlertDescription>
  </AlertContent>{#if action}<AlertAction>
      {@render action()}
    </AlertAction>{/if}{#if onDismiss}<AlertAction
      class="-my-1.5 -mr-2 self-start max-sm:w-auto max-sm:pl-0"
    >
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t("common.dismiss")}
        onclick={onDismiss}
      >
        <X aria-hidden="true" />
      </Button>
    </AlertAction>{/if}
</Alert>
