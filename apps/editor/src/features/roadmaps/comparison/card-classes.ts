/** A card of a comparison, its colours and bar left to what it holds. */
export const CARD_CLASSES = "flex flex-col gap-3 border p-4"

export const CARD_TITLE_CLASSES =
  "max-w-120 text-heading-xs wrap-break-word whitespace-pre-line"

/** A card of what a version has where it is, or of what is gone from there. */
export const CARD_LOOK_CLASSES = {
  here: "bg-card text-card-foreground shadow-card-bar",
  gone: "border-dashed bg-muted text-muted-foreground",
} as const
