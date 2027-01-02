import type { TargetLink } from "@/components/layout/linked-target"

/** What lets the page focus an item's card or row (STY-315). */
export interface ItemTarget extends Pick<TargetLink, "ref"> {
  /** Its name, for assistive technology. */
  label: string
}
