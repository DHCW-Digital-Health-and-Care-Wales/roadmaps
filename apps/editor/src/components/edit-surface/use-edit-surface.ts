import {
  getEditSurfaceContext,
  hasEditSurfaceContext,
  type EditSurfaceContextValue,
} from "./edit-surface-context.svelte.ts"

export function useEditSurface(): EditSurfaceContextValue {
  if (!hasEditSurfaceContext()) {
    throw new Error(
      "useEditSurface requires provideEditSurface() in an ancestor component",
    )
  }
  return getEditSurfaceContext()
}
