/**
 * Canonical shareable hash URL for a route, a saved snapshot's or an item's (`ADR-004`,
 * `STY-188` D5, `STY-229` S8, `STY-316` S3): preserves the deployment's origin and base
 * pathname, puts the clean route pathname in the hash, and never carries transient query
 * strings or fragments.
 */
export function canonicalSnapshotUrl(
  routePathname: string,
  location: Pick<Location, "origin" | "pathname"> = window.location,
): string {
  const cleanRoute = routePathname.split(/[?#]/, 1)[0] ?? routePathname
  const normalised = cleanRoute.startsWith("/") ? cleanRoute : `/${cleanRoute}`
  return `${location.origin}${location.pathname}#${normalised}`
}
