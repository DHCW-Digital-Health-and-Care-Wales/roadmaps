import { act, screen, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest"

import type { ItemsAtRevision } from "@/domain/roadmap/organisation-items-repository"
import type { Organisation } from "@/domain/roadmap/organisation"
import type { RoadmapTag } from "@/domain/roadmap/roadmap-item"
import { assignmentsOf } from "@/features/assignments/testing/test-assignments"
import { recordSayings } from "@/features/roadmaps/testing/record-sayings"
import { AppError } from "@/lib/errors"
import { DESKTOP_WIDTH, WIDE_DESKTOP_WIDTH } from "@/lib/use-media-query"
import { deferred } from "@/test/deferred"
import { matchMediaQueries } from "@/test/media-query"

import {
  APP,
  BOOKING,
  headerBox,
  item,
  main,
  marked,
  openSearch,
  resultOf,
  results,
  row,
  SIAN,
} from "../testing/open-search"

// Filters typed into a search (STY-326). What is read as one is `typed-filters.test.ts`'s,
// and what each leaves, `find-results.test.ts`'s. That no request holds one is
// `tests/e2e/api/search.spec.ts`'s.

const CYBER = { id: "cyber", en: "Cyber security", cy: "Seiber" }
const SKILLS = { id: "skills", en: "Cyber skills", cy: "Seiber" }
const items = {
  app: [
    item("Scan letters", 1, { tags: [CYBER] }),
    item("Send letters", 2, { placement: "later", tags: [SKILLS] }),
    item("Text reminders", 3, { tags: [CYBER] }),
  ],
}
const lists = { tags: [CYBER, SKILLS] }
/** Its tag is retired, so no list has it: only the items do. */
const oldLetters = item("Old letters", 1, {
  tags: [{ id: "old", en: "Old tag", cy: "" }],
})
const answerOf = (own: (typeof items)["app"]) =>
  new Map<string, ItemsAtRevision>([
    ["app", { revision: 1, items: own }],
    ["booking", { revision: 1, items: [] }],
  ])

const open = (path: string, rest: Parameters<typeof openSearch>[0] = {}) =>
  openSearch({ path: `/dhcw/search${path}`, items, lists, ...rest })

const box = () => main().getByRole("searchbox")
const chosen = (name = "Chosen filters") => {
  const list = main().queryByRole("list", { name })
  return list
    ? within(list)
        .getAllByRole("button")
        .map(({ textContent }) => textContent)
    : []
}
const NO_TAG = /^There's no “.*” in the filter “Tag”/
const itemsFound = (count: number) =>
  main().findByRole("heading", { name: `Items (${String(count)})` })

afterEach(() => {
  vi.useRealTimers()
})

describe("In the page's box", () => {
  it("shows what a filter finds as it is typed, and on Enter puts it with the panel's (S1)", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    const { user, address } = await open("?q=text&in=now")
    await itemsFound(1)
    await user.clear(box())

    await user.type(box(), 'tag:"cyber security" letters')
    const asTyped = results()
    expect(asTyped).toEqual(
      expect.arrayContaining(["Items (1)", "Scan letters"]),
    )
    const filters = [
      "Remove Horizon or section: Now",
      "Remove Tag: Cyber security",
    ]
    expect(chosen()).toEqual(filters)
    expect(address().search).toEqual({ q: "text", in: "now" })

    await user.keyboard("{Enter}")

    await waitFor(() => {
      expect(address().search).toEqual({
        q: "letters",
        in: "now",
        tag: "cyber",
      })
    })
    expect(box()).toHaveValue("letters")
    expect(box()).toHaveFocus()
    expect(results()).toEqual(asTyped)
    expect(chosen()).toEqual(filters)
    expect(screen.getByRole("checkbox", { name: /^Cyber sec/ })).toBeChecked()
  })

  it("empties for a filter chosen already, pressed twice, and goes back in one step", async () => {
    const { user, address, router } = await open("?tag=skills")
    await itemsFound(1)

    await user.type(box(), "tag:seiber{Enter}{Enter}")

    await waitFor(() => {
      expect(address().search).toEqual({ tag: "skills,cyber" })
    })
    expect(box()).toHaveValue("")
    await user.type(box(), "tag:seiber{Enter}")
    expect(address().search).toEqual({ tag: "skills,cyber" })
    expect(box()).toHaveValue("")

    act(() => {
      router.history.back()
    })
    await itemsFound(1)
    expect(address().search).toEqual({ tag: "skills" })
  })

  it("keeps a typed filter as another is chosen in the panel, and takes it back by its own button", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    const { user, address } = await open("?q=letters")
    await itemsFound(2)
    await user.type(box(), " -in:later tag:seiber")

    await user.click(screen.getByRole("checkbox", { name: /^Now/ }))
    await waitFor(() => {
      expect(address().search).toEqual({
        q: "letters",
        in: "now",
        tag: "cyber,skills",
        "-in": "later",
      })
    })
    expect(box()).toHaveValue("letters")

    await user.type(box(), " title:send")
    const remove = main().getByRole("button", { name: "Remove Title: send" })
    await user.click(remove)
    await waitFor(() => {
      expect(address().search).not.toHaveProperty("title")
    })
    expect(chosen()).not.toContain("Remove Title: send")
    expect(box()).toHaveValue("letters")
  })

  it("leaves the reads alone as focus goes, though the filter typed was chosen already", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { user, reads } = await open("?tag=cyber")
    await itemsFound(2)
    await user.type(box(), 'tag:"cyber security"')
    await act(() => vi.advanceTimersByTimeAsync(61_000))

    await user.click(main().getByRole("heading", { level: 1 }))

    expect(box()).toHaveValue("")
    expect(reads.roadmaps).toHaveBeenCalledOnce()
  })
})

describe("In the chosen filters (S2, S3, S6)", () => {
  const QUERY = 'title:letters roadmap:"nhs wales app" -in:later -tag:nawr'

  it.each([
    {
      language: "en" as const,
      list: "Chosen filters",
      names: [
        "Remove Roadmap: NHS Wales App",
        "Remove Title: letters",
        "Remove Horizon or section: except Later",
      ],
      none: "There's no “nawr” in the filter “Tag”, so we left out results with those words.",
    },
    {
      language: "cy" as const,
      list: "Hidlyddion a ddewiswyd",
      names: [
        "Tynnu Map trywydd: NHS Wales App",
        "Tynnu Teitl: letters",
        "Tynnu Gorwel neu adran: ac eithrio Hwyrach",
      ],
      none: "Does dim “nawr” yn yr hidlydd “Tag”, felly fe wnaethon ni hepgor canlyniadau sy'n cynnwys y geiriau hynny.",
    },
  ])(
    "a title, a roadmap and what is left out are each there to remove, in $language",
    async ({ language, list, names, none }) => {
      const { user, address } = await open(`?q=${encodeURIComponent(QUERY)}`, {
        render: { language },
      })
      await main().findByRole("heading", { name: "Scan letters" })

      expect(chosen(list)).toEqual(names)
      expect(main().getByText(none)).toBeInTheDocument()
      expect(results()).not.toContain("Send letters")
      expect(address().search).toEqual({
        q: "-tag:nawr",
        roadmap: "app",
        title: "letters",
        "-in": "later",
      })

      for (const name of names) {
        await user.click(main().getByRole("button", { name }))
      }
      await waitFor(() => {
        expect(address().search).toEqual({ q: "-tag:nawr" })
      })
    },
  )

  it("mark a title's words in the results, and say where the other language has them", async () => {
    await open("?q=app&title=letters&title=apwyntiadau", {
      roadmaps: [APP, { ...BOOKING, vision: { en: "An app", cy: "" } }],
      items: { app: [item("App letters", 1)] },
    })
    await itemsFound(1)
    expect(
      marked(main().getByRole("heading", { name: "App letters" })),
    ).toEqual(["App", "letters"])
    const line = resultOf("Outpatient booking").getByText(/^Trefnu/)
    expect(line).toHaveAttribute("lang", "cy")
    expect(marked(line)).toEqual(["apwyntiadau"])
  })

  it("mark the words on screen of a title whose other language alone has them all", async () => {
    await open("?title=app+cymru", {
      roadmaps: [{ ...APP, title: { en: "NHS Wales App", cy: "App Cymru" } }],
      items: {},
    })
    const title = await main().findByRole("heading", { name: "NHS Wales App" })
    expect(marked(title)).toEqual(["App"])
  })

  it("show one name's several entries apart, to remove one, and the same from their address (S4)", async () => {
    const { user, address } = await open("?q=tag:seiber", {
      render: { language: "cy" },
    })
    await waitFor(() => {
      expect(address().search).toEqual({ tag: "cyber,skills" })
    })
    const list = "Hidlyddion a ddewiswyd"
    expect(chosen(list)).toEqual([
      "Tynnu Tag: Seiber (Cyber security)",
      "Tynnu Tag: Seiber (Cyber skills)",
    ])
    expect(main().getAllByText("Cyber skills")[0]).toHaveAttribute("lang", "en")

    await user.click(
      main().getByRole("button", { name: "Tynnu Tag: Seiber (Cyber skills)" }),
    )
    expect(address().search).toEqual({ tag: "cyber" })
    expect(chosen(list)).toEqual(["Tynnu Tag: Seiber (Cyber security)"])
  })
})

describe("A value that nothing has (S5)", () => {
  it("is searched for as words, and said so once it is searched for", async () => {
    const { user, address } = await open("?q=text")
    await itemsFound(1)
    const said = recordSayings()
    await user.clear(box())

    await user.type(box(), "tag:scan")
    await itemsFound(1)
    expect(results()).toContain("Scan letters")
    expect(main().queryByText(NO_TAG)).not.toBeInTheDocument()

    await user.keyboard("{Enter}")
    const line =
      "There's no “scan” in the filter “Tag”, so we searched for it as words."
    expect(await main().findByText(line)).toBeInTheDocument()
    expect(box()).toHaveValue("tag:scan")
    expect(address().search).toEqual({ q: "tag:scan" })
    await waitFor(() => {
      expect(said).toContain(`${line} 1 result for “scan”.`)
    })

    await user.type(box(), "s")
    expect(main().queryByText(NO_TAG)).not.toBeInTheDocument()
  })

  it("says nothing as focus leaves the box, when it could move what is being pressed", async () => {
    const { user, address } = await open("")
    await main().findByRole("button", { name: "Filters" })
    await user.type(box(), "tag:scan")

    await user.click(main().getByRole("heading", { level: 1 }))
    expect(address().search).toEqual({ q: "tag:scan" })
    expect(main().queryByText(NO_TAG)).not.toBeInTheDocument()

    await user.type(box(), "{Enter}")
    expect(await main().findByText(NO_TAG)).toBeInTheDocument()

    // Nor for a filter that changes nothing.
    await user.clear(box())
    await user.type(box(), "tag:scan in:now{Enter}")
    expect(await main().findByText(NO_TAG)).toBeInTheDocument()
    await user.type(box(), " in:now")
    await user.click(main().getByRole("heading", { level: 1 }))
    expect(box()).toHaveValue("tag:scan")
    expect(main().queryByText(NO_TAG)).not.toBeInTheDocument()
  })
})

describe("While the names are read", () => {
  it("waits for them from the header's box, and keeps what is typed meanwhile and one step back", async () => {
    matchMediaQueries(WIDE_DESKTOP_WIDTH)
    const answer = deferred<ReadonlyMap<string, ItemsAtRevision>>()
    const { user, address, router } = await openSearch({
      path: "/dhcw/families",
      items,
      lists,
      listAllItems: () => answer.promise,
    })
    await user.type(headerBox(), 'tag:"old tag" letters{Enter}')
    await main().findByRole("heading", { level: 1, name: "Search" })
    await main().findAllByText("Loading items…")
    expect(address().search).toEqual({ q: 'tag:"old tag" letters' })
    expect(main().queryByText(NO_TAG)).not.toBeInTheDocument()
    expect(results()).not.toContain("Roadmaps (1)")

    await act(async () => {
      answer.resolve(answerOf([oldLetters]))
      await answer.promise
    })

    await waitFor(() => {
      expect(address().search).toEqual({ q: "letters", tag: "old" })
    })
    expect(chosen()).toEqual(["Remove Tag: Old tag (Retired)"])
    expect(box()).toHaveValue("letters")
    act(() => {
      router.history.back()
    })
    await waitFor(() => {
      expect(address().pathname).toBe("/dhcw/families")
    })
  })

  it("leaves out a filter taken from the box meanwhile", async () => {
    const answer = deferred<ReadonlyMap<string, ItemsAtRevision>>()
    const { user, address } = await open("?q=tag:seiber&in=now", {
      listAllItems: () => answer.promise,
    })
    await main().findAllByText("Loading items…")
    await user.clear(box())
    await user.type(box(), "letters")

    await act(async () => {
      answer.resolve(answerOf(items.app))
      await answer.promise
    })
    await itemsFound(1)
    expect(chosen()).toEqual(["Remove Horizon or section: Now"])
    await user.keyboard("{Enter}")
    await waitFor(() => {
      expect(address().search).toEqual({ q: "letters", in: "now" })
    })
  })

  it("shows the words of a search gone back to, though its filters are those typed since", async () => {
    matchMediaQueries(DESKTOP_WIDTH, WIDE_DESKTOP_WIDTH)
    const answer = deferred<ReadonlyMap<string, ItemsAtRevision>>()
    const { user, address, router } = await open("?tag=cyber", {
      listAllItems: () => answer.promise,
      lists: { tags: [CYBER] },
    })
    await user.type(headerBox(), "tag:seiber{Enter}")
    await waitFor(() => {
      expect(box()).toHaveValue("tag:seiber")
    })
    await user.clear(box())
    await user.type(box(), "letters")

    act(() => {
      router.history.back()
    })

    await waitFor(() => {
      expect(address().search).toEqual({ tag: "cyber" })
    })
    expect(box()).toHaveValue("")
  })

  const named = (id: string, en: string, cy: string): Organisation => ({
    id,
    abbreviation: null,
    name: { en, cy },
    shortName: { en, cy },
    national: false,
    retiredAt: null,
  })
  const PHW = named("phw", "Public Health", "Iechyd")
  const HEIW = named("heiw", "Health Education", "Iechyd")

  it.each([
    {
      list: "listTags" as const,
      typed: "tag:seiber",
      lists: { tags: [CYBER] },
      found: "Remove Tag: Cyber security",
      late: { tags: [SKILLS] },
      now: [CYBER, SKILLS],
      address: { tag: "skills,cyber" },
    },
    {
      list: "listOrganisations" as const,
      typed: "for:iechyd",
      lists: { organisations: [PHW] },
      found: "Remove Who it's for: Public Health",
      late: { organisationIds: ["heiw"] },
      now: [PHW, HEIW],
      address: { for: "phw,heiw" },
    },
  ])(
    "waits for $list, read again for what the items have (S4)",
    async ({ list, typed, lists: first, found, late, now, address: then }) => {
      const answer = deferred<ReadonlyMap<string, ItemsAtRevision>>()
      const { address, repository } = await open(`?q=${typed}`, {
        listAllItems: () => answer.promise,
        lists: first,
      })
      await main().findByRole("button", { name: found })
      const again = deferred<never>()
      repository[list] = () => again.promise
      await act(async () => {
        answer.resolve(answerOf([item("Late", 4, late)]))
        await answer.promise
      })
      expect(address().search).toEqual({ q: typed })

      await act(async () => {
        again.resolve(now as never)
        await again.promise
      })
      await waitFor(() => {
        expect(address().search).toEqual(then)
      })
      expect(results()).toContain("Late")
    },
  )

  it("doesn't go on loading a list whose second read the session's end stopped", async () => {
    const answer = deferred<ReadonlyMap<string, ItemsAtRevision>>()
    const { repository, authClient } = await open("?q=tag:seiber+unheard", {
      listAllItems: () => answer.promise,
      lists: { tags: [CYBER] },
    })
    await main().findByRole("button", { name: "Remove Tag: Cyber security" })
    repository.listTags = () => new Promise(() => undefined)
    await act(async () => {
      answer.resolve(answerOf([item("Late", 4, { tags: [SKILLS] })]))
      await answer.promise
    })
    await main().findByText("Loading filters…")

    act(() => {
      authClient.reportUnauthenticated()
    })

    await main().findByText("Your session has expired")
    await waitFor(() => {
      expect(main().queryByText("Loading filters…")).not.toBeInTheDocument()
    })
  })

  it("offers two of one name apart, one of them retired (S4)", async () => {
    await open("?q=seiber", {
      lists: { tags: [CYBER] },
      render: { language: "cy" },
    })
    await main().findByRole("link", {
      name: "Tag: Seiber (Wedi'i ymddeol) (1)",
    })
    expect(
      main().getByRole("link", { name: "Tag: Seiber (2)" }),
    ).toBeInTheDocument()
  })

  it("keeps what may name more as the panel is used, and adds it once it is read (S4)", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    const answer = deferred<ReadonlyMap<string, ItemsAtRevision>>()
    const { user, address } = await open("?q=title:letters+tag:%22old+tag%22", {
      listAllItems: () => answer.promise,
      lists: { tags: [{ id: "new", en: "Old tag", cy: "" }] },
    })
    await main().findByRole("button", { name: "Remove Tag: Old tag" })

    await user.click(screen.getByRole("checkbox", { name: /^Now/ }))
    await user.click(screen.getByRole("checkbox", { name: /^Later/ }))
    await waitFor(() => {
      expect(address().search).toEqual({
        q: 'tag:"old tag"',
        title: "letters",
        in: "now,later",
      })
    })
    await user.click(main().getByRole("button", { name: /^Remove Title/ }))
    await act(async () => {
      answer.resolve(answerOf([oldLetters]))
      await answer.promise
    })

    await waitFor(() => {
      expect(address().search).toEqual({ in: "now,later", tag: "old,new" })
    })
  })

  it("doesn't take the reader back from a page they have gone on to", async () => {
    const answer = deferred<ReadonlyMap<string, ItemsAtRevision>>()
    const { address, router } = await open("?q=tag:seiber", {
      listAllItems: () => answer.promise,
    })
    await main().findAllByText("Loading items…")

    // The next page is on its way, and this one still on screen, as the names come.
    const nextPage = deferred<undefined>()
    const { options } = router.routesByPath["/$tenantSlug/families"]
    options.loader = () => nextPage.promise
    onTestFinished(() => {
      delete options.loader
    })
    const gone = router.navigate({
      to: "/$tenantSlug/families",
      params: { tenantSlug: "dhcw" },
    })
    await act(async () => {
      answer.resolve(answerOf(items.app))
      await answer.promise
    })
    await itemsFound(3)
    await act(async () => {
      nextPage.resolve(undefined)
      await gone
    })

    expect(address().pathname).toBe("/dhcw/families")
  })

  it("doesn't say there is no such value while they couldn't be read, and finds it at the next try", async () => {
    const listAllItems = vi
      .fn<() => Promise<ReadonlyMap<string, ItemsAtRevision>>>()
      .mockRejectedValueOnce(new AppError("forbidden"))
      .mockResolvedValue(answerOf(items.app))
    const { user, address } = await open("?q=tag:unheard+letters", {
      listAllItems,
      lists: { tags: [CYBER, SKILLS, { id: "new", en: "Unheard", cy: "" }] },
      items: {},
    })
    await main().findByText("Couldn't load everything")
    expect(main().queryByText(NO_TAG)).not.toBeInTheDocument()
    // It is a tag in the list, but an item may have a retired one of the name.
    expect(address().search).toEqual({ q: "tag:unheard letters" })

    await user.type(box(), "{Enter}")

    await waitFor(() => {
      expect(address().search).toEqual({ q: "letters", tag: "new" })
    })
    expect(box()).toHaveValue("letters")
  })

  it("shows nothing of what a lead left out may lead while the leads and what the reader may edit disagree", async () => {
    // The reader may edit it, but leads are read again before it is said whose it is.
    await open(`?q=letters&-lead=${SIAN.personId}`, {
      roadmaps: [APP, { ...BOOKING, canEdit: true }],
      items: { booking: [item("Book letters", 4)] },
      assignments: [
        assignmentsOf(BOOKING, [SIAN], null),
        new Promise(() => undefined),
      ],
    })
    await main().findByRole("button", { name: /^Remove Assigned lead/ })
    await main().findByText("Loading assigned leads…")
    expect(results()).not.toContain("Book letters")
  })

  it.each(["header's box", "list under the header's box", "page's box"])(
    "waits for an old list to be checked, which may name another, from the %s (S4, S7)",
    async (from) => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      matchMediaQueries(DESKTOP_WIDTH, WIDE_DESKTOP_WIDTH)
      const { user, address, setListed, reads } = await open("?q=letters")
      await itemsFound(2)
      const typed = 'roadmap:"nhs wales app"'
      const searched = from === "page's box" ? box() : headerBox()
      await user.clear(searched)
      await user.type(searched, typed)
      await act(() => vi.advanceTimersByTimeAsync(61_000))
      const answer = deferred<undefined>()
      const second = { ...BOOKING, title: APP.title }
      reads.roadmaps.mockImplementationOnce(async () => {
        await answer.promise
        return [APP, second]
      })
      setListed({ roadmaps: [APP, second] })

      if (from.startsWith("list")) await user.click(await row(/^See all/))
      else await user.keyboard("{Enter}")
      await waitFor(() => {
        expect(address().search).toEqual({ q: typed })
      })
      await itemsFound(3)
      await act(async () => {
        answer.resolve(undefined)
        await answer.promise
      })

      await waitFor(() => {
        expect(address().search).toEqual({ roadmap: "app,booking" })
      })
    },
  )

  it("finds all that a typed filter names with one offered under the header's box, from an old list (S7, STY-323 S8)", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    matchMediaQueries(DESKTOP_WIDTH, WIDE_DESKTOP_WIDTH)
    const { user, address, setListed } = await open("?q=letters")
    await itemsFound(2)
    await user.type(headerBox(), 'roadmap:"nhs wales app" security')
    await act(() => vi.advanceTimersByTimeAsync(61_000))
    setListed({ roadmaps: [APP, { ...BOOKING, title: APP.title }] })

    await user.click(await row(/^Tag: Cyber security/))

    await waitFor(() => {
      expect(address().search).toEqual({ roadmap: "app,booking", tag: "cyber" })
    })
  })

  it("keeps what may name more in a search the page offers meanwhile (S4)", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    matchMediaQueries(DESKTOP_WIDTH, WIDE_DESKTOP_WIDTH)
    const { user, address, reads } = await open("?q=letters")
    await itemsFound(2)
    await act(() => vi.advanceTimersByTimeAsync(61_000))
    reads.roadmaps.mockReturnValue(new Promise(() => undefined))
    await user.type(headerBox(), 'roadmap:"nhs wales app" security{Enter}')

    await user.click(
      await main().findByRole("link", { name: /^Tag: Cyber security/ }),
    )

    await waitFor(() => {
      expect(address().search).toEqual({
        q: 'roadmap:"nhs wales app"',
        tag: "cyber",
      })
    })
  })

  it("keeps the results of a value nothing has as they are checked again, and if that fails", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { router, repository } = await open("?q=tag:letters")
    await main().findByText(NO_TAG)
    const found = results()
    await act(() => vi.advanceTimersByTimeAsync(61_000))
    const answer = deferred<RoadmapTag[]>()
    repository.listTags = () => answer.promise

    await act(() =>
      router.navigate({
        to: "/$tenantSlug/members",
        params: { tenantSlug: "dhcw" },
      }),
    )
    act(() => {
      router.history.back()
    })
    await itemsFound(2)
    expect(results()).toEqual(found)
    expect(main().queryByText(NO_TAG)).not.toBeInTheDocument()

    await act(async () => {
      answer.reject(new AppError("forbidden"))
      await answer.promise.catch(() => undefined)
    })
    await main().findByText("Couldn't load everything")
    expect(results()).toEqual(found)
  })

  it("names nothing once the session has ended, held or not", async () => {
    matchMediaQueries(DESKTOP_WIDTH, WIDE_DESKTOP_WIDTH)
    const { user, address, authClient } = await open("?q=letters")
    await itemsFound(2)
    act(() => {
      authClient.reportUnauthenticated()
    })
    await main().findByText("Your session has expired")

    await user.type(headerBox(), "tag:seiber{Enter}")
    await waitFor(() => {
      expect(box()).toHaveValue("tag:seiber")
    })
    await user.type(box(), " in:now{Enter}")
    expect(results()).toEqual([])
    expect(address().search).toEqual({ q: "tag:seiber in:now" })
  })
})

describe("An address anyone wrote", () => {
  it("shows what it can't name, and goes on without it", async () => {
    const { user, address } = await open(
      "?roadmap=gone,gone&-lead=nobody&title=letters%5C%2C+scan&-title=1.10",
      { roadmaps: [APP, BOOKING] },
    )
    await main().findByRole("heading", {
      name: "Nothing matches these filters",
    })
    expect(chosen()).toEqual([
      "Remove Roadmap: unknown (finds nothing now)",
      "Remove Title: letters, scan",
      "Remove Assigned lead: except unknown (finds nothing now)",
      "Remove Title: except 1.1",
    ])

    await user.click(main().getByRole("button", { name: /^Remove Roadmap/ }))
    await itemsFound(1)
    expect(results()).toContain("Scan letters")
    expect(address().search).not.toHaveProperty("roadmap")
  })
})
