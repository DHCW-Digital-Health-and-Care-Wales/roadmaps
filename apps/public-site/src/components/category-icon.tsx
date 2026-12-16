import type { Category } from "../lib/content"

const SIZE_CLASSES = {
  small: { circle: "h-10 w-10", icon: "h-5 w-5" },
  large: { circle: "h-12 w-12", icon: "h-6 w-6" },
}

/** A category's icon, white on its colour. Decorative. */
export function CategoryIcon({
  category,
  size,
}: {
  category: Category
  size: keyof typeof SIZE_CLASSES
}) {
  const { icon: Icon, iconClasses } = category
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-full text-inverse ${iconClasses} ${SIZE_CLASSES[size].circle}`}
    >
      <Icon className={SIZE_CLASSES[size].icon} />
    </span>
  )
}
