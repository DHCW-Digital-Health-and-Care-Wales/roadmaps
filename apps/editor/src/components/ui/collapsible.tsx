// Deviates from upstream shadcn (ADR-010): imports cn from @/lib/utils. Adds
// `variant="details"` on `CollapsibleContent` for DHCW's left-bordered disclosure panel
// (CHO-108), keeping unstyled `default` for structural panels.
import { Collapsible as CollapsiblePrimitive } from "@base-ui/react/collapsible"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

function Collapsible({ ...props }: CollapsiblePrimitive.Root.Props) {
  return <CollapsiblePrimitive.Root data-slot="collapsible" {...props} />
}

function CollapsibleTrigger({ ...props }: CollapsiblePrimitive.Trigger.Props) {
  return (
    <CollapsiblePrimitive.Trigger data-slot="collapsible-trigger" {...props} />
  )
}

const collapsibleContentVariants = cva("", {
  variants: {
    variant: {
      default: "",
      details: "border-l-4 border-border py-1 pl-4",
    },
  },
  defaultVariants: {
    variant: "default",
  },
})

function CollapsibleContent({
  className,
  variant = "default",
  ...props
}: CollapsiblePrimitive.Panel.Props &
  VariantProps<typeof collapsibleContentVariants>) {
  return (
    <CollapsiblePrimitive.Panel
      data-slot="collapsible-content"
      className={cn(collapsibleContentVariants({ variant }), className)}
      {...props}
    />
  )
}

export { Collapsible, CollapsibleTrigger, CollapsibleContent }
