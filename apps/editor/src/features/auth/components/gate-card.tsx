import type { ComponentProps } from "react"

import { cn } from "@/lib/utils"

/**
 * The header-only shell's centred card (STY-109 Design 2B): one column, 520px at most,
 * with DHCW's card bar, holding sign-in, a refusal or what follows a sign-in.
 */
export function GateCard({ className, ...props }: ComponentProps<"section">) {
  return (
    <section
      data-slot="gate-card"
      className={cn(
        "mx-auto flex w-full max-w-130 flex-col gap-4 border bg-card p-6 text-card-foreground shadow-card-bar sm:p-8",
        className,
      )}
      {...props}
    />
  )
}
