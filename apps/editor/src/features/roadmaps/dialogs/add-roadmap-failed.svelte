<script lang="ts">
  import { CircleAlert } from "@lucide/svelte"

  import DismissibleNotice from "@/components/layout/dismissible-notice.svelte"
  import { useTranslation } from "@/i18n"
  import type { AppError } from "@/lib/errors"

  import { useFailureMessages } from "../failure-messages"

  interface AddRoadmapFailedProps {
    failure: AppError
    onDismiss: () => void
    /** Where it sits: the form's footer, above the buttons. */
    class?: string | undefined
  }

  /**
   * Why a roadmap couldn't be added, and who can put it right (STY-041 S7). What was typed
   * stays in the form.
   */
  const {
    failure,
    onDismiss,
    class: className,
  }: AddRoadmapFailedProps = $props()

  const translation = useTranslation()
  const failures = useFailureMessages()
</script>

<DismissibleNotice
  role="alert"
  class={className}
  variant="destructive"
  Icon={CircleAlert}
  title={translation.t("roadmaps.add.failed.title")}
  {onDismiss}
>
  <p>{failures.write("add", failure.kind)}</p>
</DismissibleNotice>
