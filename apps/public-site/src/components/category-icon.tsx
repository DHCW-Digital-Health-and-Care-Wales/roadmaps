import type { Category } from "../lib/content"
import iconClasses from "./category-icon.module.css"

/** A category's icon, white on its colour. Decorative. */
export function CategoryIcon({
  category,
  size,
}: {
  category: Category
  size: "small" | "large"
}) {
  const { icon: Icon, iconTone } = category
  return (
    <span
      aria-hidden="true"
      className={[iconClasses.circle, iconClasses[iconTone]].join(" ")}
      data-size={size}
    >
      <Icon />
    </span>
  )
}
