import {
  ArrowRightLeftIcon,
  MinusIcon,
  PencilIcon,
  PlusIcon,
} from "lucide-react"
import type { ReactNode } from "react"

import { Badge } from "@/components/ui/badge"

const LOOKS = {
  added: { variant: "success", Icon: PlusIcon },
  removed: { variant: "danger", Icon: MinusIcon },
  moved: { variant: "info", Icon: ArrowRightLeftIcon },
  edited: { variant: "warning", Icon: PencilIcon },
} as const

/** What kind of change was made, by a word and an icon as well as a colour (EPC-032). */
export function ChangeBadge({
  kind,
  children,
}: {
  kind: keyof typeof LOOKS
  children: ReactNode
}) {
  const { variant, Icon } = LOOKS[kind]
  return (
    <Badge variant={variant}>
      <Icon aria-hidden="true" />
      {children}
    </Badge>
  )
}
