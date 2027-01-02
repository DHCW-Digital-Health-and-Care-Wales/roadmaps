import { act, render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { type Deferred, deferred } from "@/test/deferred"

import { type LinkedTargetOptions, useLinkedTarget } from "./linked-target"

// What every address that names something on a page shares. What an item's and a person's own
// pages add is their page tests' (`roadmap-detail-page-linked-item`, `members-page-linked-person`).

type PageProps = Partial<Omit<LinkedTargetOptions, "readAfresh" | "key">> & {
  /** The page has what the address names. */
  held?: boolean
  /** What the page draws it as. */
  as?: "div" | "section"
}

/** Each read the page has begun, oldest first, for a test to settle. */
let reads: Deferred<null>[]

beforeEach(() => {
  reads = []
})

function Page({ held = true, as: Target = "div", ...props }: PageProps) {
  const { link, missing, dismissMissing } = useLinkedTarget({
    named: true,
    key: held ? "huw" : undefined,
    drawn: true,
    connected: true,
    readFailed: false,
    ...props,
    readAfresh: () => {
      const read = deferred<null>()
      reads.push(read)
      return read.promise
    },
  })
  return (
    <>
      <button type="button">Refresh</button>
      {missing && (
        <button type="button" onClick={dismissMissing}>
          Nobody there
        </button>
      )}
      <Target ref={link?.ref} tabIndex={-1} data-testid="target">
        {link && "From your link"}
      </Target>
    </>
  )
}

function open(props: PageProps = {}) {
  let current = props
  const { rerender } = render(<Page {...current} />)
  return {
    update: (next: PageProps) => {
      current = { ...current, ...next }
      rerender(<Page {...current} />)
    },
  }
}
const settle = (index = reads.length - 1) =>
  act(async () => {
    reads[index]?.resolve(null)
    await reads[index]?.promise
  })
const target = () => screen.getByTestId("target")
const notice = () => screen.queryByRole("button", { name: "Nobody there" })

describe("Going to what the address names", () => {
  it("marks it at once, but goes to it only when it has read again and all is drawn", async () => {
    const { update } = open({ drawn: false })
    expect(target()).toHaveTextContent("From your link")

    await settle()
    expect(target()).not.toHaveFocus()
    update({ drawn: true })

    expect(target()).toHaveFocus()
  })

  it("goes to it once", async () => {
    const { update } = open()
    await settle()
    act(() => {
      target().blur()
    })

    update({ drawn: false })
    update({ drawn: true })

    expect(target()).not.toHaveFocus()
    expect(target()).toHaveTextContent("From your link")
  })

  it("only marks it for a reader who has gone to a control by then", async () => {
    open()
    const refresh = screen.getByRole("button", { name: "Refresh" })
    act(() => {
      refresh.focus()
    })

    await settle()

    expect(refresh).toHaveFocus()
    expect(target()).toHaveTextContent("From your link")
  })

  it("keeps focus on it when it is drawn as something else, unless the reader has moved on", async () => {
    const { update } = open()
    await settle()
    update({ as: "section" })
    expect(target().tagName).toBe("SECTION")
    expect(target()).toHaveFocus()

    const refresh = screen.getByRole("button", { name: "Refresh" })
    act(() => {
      refresh.focus()
    })
    update({ as: "div" })

    expect(refresh).toHaveFocus()
  })

  it("starts over when the session ends as it reads, dropping that read's answer", async () => {
    const { update } = open()
    update({ connected: false })
    update({ connected: true })
    expect(reads).toHaveLength(2)

    await settle(0)
    expect(target()).not.toHaveFocus()
    await settle(1)

    expect(target()).toHaveFocus()
  })
})

describe("Something that isn't there", () => {
  it("says so only once it has read again, at the top of the page, until dismissed", async () => {
    const scrolled = vi.spyOn(window, "scrollTo")
    open({ held: false })
    expect(notice()).toBeNull()

    await settle()
    expect(notice()).toBeInTheDocument()
    expect(scrolled).toHaveBeenLastCalledWith({ top: 0, behavior: "instant" })
    act(() => {
      notice()?.click()
    })

    expect(notice()).toBeNull()
  })

  it("goes to what that read found, not having said it is missing", async () => {
    const { update } = open({ held: false })
    update({ held: true })
    expect(target()).not.toHaveFocus()

    await settle()

    expect(target()).toHaveFocus()
  })

  it("says nothing after a failed read, and reads again once a later one succeeds", async () => {
    const { update } = open({ held: false })
    update({ readFailed: true })
    await settle()
    expect(notice()).toBeNull()

    update({ readFailed: false })
    expect(reads).toHaveLength(2)
    await settle()

    expect(notice()).toBeInTheDocument()
  })
})
