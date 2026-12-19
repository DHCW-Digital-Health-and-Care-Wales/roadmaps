import { describe, expect, it } from "vitest"

import { canonicalSnapshotUrl } from "./canonical-snapshot-url"

describe("canonicalSnapshotUrl", () => {
  it("builds the canonical hash URL from origin, base pathname and route pathname without query parameters", () => {
    expect(
      canonicalSnapshotUrl(
        "/cwm-aur/roadmaps/nhs-wales-app/snapshots/019b0000-0000-7000-8000-000000001001",
        {
          origin: "https://editor.example",
          pathname: "/",
        },
      ),
    ).toBe(
      "https://editor.example/#/cwm-aur/roadmaps/nhs-wales-app/snapshots/019b0000-0000-7000-8000-000000001001",
    )

    expect(
      canonicalSnapshotUrl(
        "/dhcw/roadmaps/nhs-wales-app/snapshots/019b0000-0000-7000-8000-000000001001",
        {
          origin: "https://editor.example",
          pathname: "/editor/",
        },
      ),
    ).toBe(
      "https://editor.example/editor/#/dhcw/roadmaps/nhs-wales-app/snapshots/019b0000-0000-7000-8000-000000001001",
    )
  })

  it("strips any query or fragment accidentally attached to route pathname", () => {
    expect(
      canonicalSnapshotUrl(
        "/dhcw/roadmaps/app/snapshots/019b0000-0000-7000-8000-000000001001?foo=bar#baz",
        {
          origin: "https://editor.example",
          pathname: "/",
        },
      ),
    ).toBe(
      "https://editor.example/#/dhcw/roadmaps/app/snapshots/019b0000-0000-7000-8000-000000001001",
    )
  })
})
