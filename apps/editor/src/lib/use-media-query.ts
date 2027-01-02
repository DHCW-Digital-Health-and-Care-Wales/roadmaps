import { useSyncExternalStore } from "react"

/** Tailwind's `sm` as a media query: a viewport wider than a phone's. */
export const WIDER_THAN_A_PHONE = "(min-width: 40rem)"

/** Tailwind's `md` as a media query: a tablet's width, where a page header has a row's room. */
export const TABLET_WIDTH = "(min-width: 48rem)"

/** Tailwind's `lg` as a media query: a desktop's width, wider than a tablet's. */
export const DESKTOP_WIDTH = "(min-width: 64rem)"

/** Tailwind's `xl` as a media query: a wide desktop's, where the header has a box's room. */
export const WIDE_DESKTOP_WIDTH = "(min-width: 80rem)"

/** Where the system asks for reduced motion: nothing glides or travels. */
export const REDUCED_MOTION = "(prefers-reduced-motion: reduce)"

/** Whether the viewport matches a media `query`, following it as the viewport changes. */
export function useMediaQuery(query: string): boolean {
  const subscribe = (onChange: () => void) => {
    const list = window.matchMedia(query)
    list.addEventListener("change", onChange)
    return () => {
      list.removeEventListener("change", onChange)
    }
  }
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches)
}
