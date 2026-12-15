<script lang="ts" module>
  import type { AppError } from "@/lib/errors"

  export interface FamilyWriteFailedProps {
    action: "add" | "change"
    error: AppError
    onDismiss: () => void
  }
</script>

<script lang="ts">
  import { CircleAlert } from "@lucide/svelte"

  import DismissibleNotice from "@/components/layout/dismissible-notice.svelte"
  import { useTranslation } from "@/i18n"

  import { useFailureMessages } from "../failure-messages"

  /** Why adding or changing a family failed; what was typed stays in the form. */
  const { action, error, onDismiss }: FamilyWriteFailedProps = $props()

  const translation = useTranslation()
  const failures = useFailureMessages()
</script>

<DismissibleNotice
  role="alert"
  variant="destructive"
  Icon={CircleAlert}
  title={translation.t(`roadmaps.families.notice.failed.${action}`)}
  {onDismiss}
  class="max-w-2xl"
>
  <p>{failures.write("families", error.kind)}</p>
</DismissibleNotice>
