import { useQueryClient } from "@tanstack/react-query"
import { InfoIcon } from "lucide-react"
import { useState, useSyncExternalStore } from "react"
import { useTranslation } from "react-i18next"

import { DismissibleNotice } from "@/components/layout/dismissible-notice"
import { Button } from "@/components/ui/button"
import { heldApiSessionOf } from "@/domain/auth/auth-client"
import { useAuth } from "@/features/auth/use-auth"

import { SearchField } from "../components/search-field"
import { SearchResults } from "../components/search-results"
import type { Filters } from "../filters"
import type { KeptSearchRefusal } from "../kept-search"
import { rememberSearch } from "../recent-searches"
import {
  addressOf,
  hasTypedFilters,
  useChangeFilters,
  useHistoryStep,
  useOpenSearch,
  useSearchedAgain,
  useSettledAddress,
  useStillHere,
} from "../search-address"
import { wordsIn } from "../search-query"
import { useReadSearch } from "../use-choice-names"
import { useSearchOwner } from "../use-search-owner"
import {
  areReadsDue,
  checkSearchReads,
  useSearchReads,
} from "../use-search-reads"

export interface SearchPageProps {
  tenantSlug: string
  /** The words in the page's address, and its filters. */
  words: string
  filters: Filters
  /** Where a sign-in came back to in a browser that couldn't keep a search (STY-321). */
  refusal: KeptSearchRefusal
}

/**
 * `/$tenantSlug/search?q=…&tag=…` (STY-320, STY-322), in API mode: what a search of the
 * organisation finds. The words and filters stay in the part of the address after its `#`,
 * which no server is sent. With neither, it offers the filters. The results follow each
 * letter typed here (STY-322 S10), and the address each search made: a step in the browser's
 * history for each letter would leave nothing to go back to.
 */
export function SearchPage(props: SearchPageProps) {
  const personId = heldApiSessionOf(useAuth().state)?.personId
  // Afresh for another person or tenant, so nothing typed or found is carried over.
  return (
    <PersonSearch
      key={JSON.stringify([props.tenantSlug, personId])}
      {...props}
    />
  )
}

function PersonSearch({
  tenantSlug,
  words,
  filters,
  refusal,
}: SearchPageProps) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const openSearch = useOpenSearch(tenantSlug)
  const owner = useSearchOwner()
  const [typed, setTyped] = useState(words)
  const [searches, setSearches] = useState(1)
  const reads = useSearchReads(tenantSlug, searches)
  const { names, read } = useReadSearch(reads)
  const changeFilters = useChangeFilters(tenantSlug, read)
  const refusedFor = useSyncExternalStore(
    refusal.subscribe,
    refusal.getSnapshot,
  )
  const edited = wordsIn(typed) !== wordsIn(words)
  useSettledAddress(tenantSlug, words, filters, read, edited)
  const isStillHere = useStillHere(tenantSlug, words, filters)
  const asked = read(typed, filters)

  const address = addressOf(words, filters)
  // The address as focus leaves the box, which is no search.
  const [left, setLeft] = useState<string | null>(null)
  const step = useHistoryStep()
  const [shown, setShown] = useState({ address, words, filters, step })
  if (shown.address !== address) {
    setShown({ address, words, filters, step })
    const before = read(shown.words, shown.filters)
    if (
      step === shown.step &&
      hasTypedFilters(shown.words, before) &&
      addressOf(before.text, before.filters) === address
    ) {
      // The same search, its typed filters now under their own keys.
      if (wordsIn(typed) === wordsIn(shown.words)) setTyped(words)
      if (left === shown.address) setLeft(address)
    } else {
      // Going back, or a link to another search, shows that one's words, which may be the
      // last one's too, with other filters.
      setTyped(words)
      if (address !== left) {
        setLeft(null)
        setSearches(searches + 1)
      }
    }
  }
  const check = () => {
    checkSearchReads(client, tenantSlug)
  }
  useSearchedAgain(() => {
    setTyped(words)
    setLeft(null)
    check()
  })
  // What to open: typed filters go under their own keys once their names are read.
  const raw = { text: wordsIn(typed), filters }
  const sent = asked.allRead ? asked : raw

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-heading-xl">{t("search.title")}</h1>
      <form
        role="search"
        aria-label={t("search.title")}
        onSubmit={(event) => {
          event.preventDefault()
          // Names over a minute old are checked first: the address settles by what they are.
          const { text, filters: chosen } = areReadsDue(client, tenantSlug)
            ? raw
            : sent
          if (owner) rememberSearch(owner, typed)
          openSearch(text, chosen)
        }}
        onBlur={({ currentTarget, relatedTarget }) => {
          // On the way to a result, perhaps: going back is to return to what was typed.
          if (currentTarget.contains(relatedTarget)) return
          if (!edited || !isStillHere()) return
          // What is being pressed must stay under the pointer, which a scroll or a check of
          // the reads could take it from.
          const next = addressOf(sent.text, sent.filters)
          if (next === address) {
            // A filter typed that was chosen already.
            setTyped(words)
            setLeft(address)
            return
          }
          setLeft(next)
          openSearch(sent.text, sent.filters, { resetScroll: false })
        }}
        className="flex gap-2"
      >
        <SearchField
          value={typed}
          onValueChange={(next) => {
            // As someone starts on other words, and not at each letter.
            if (!edited) check()
            setTyped(next)
            refusal.dismiss()
          }}
          className="flex-1"
        />
        <Button type="submit">{t("search.title")}</Button>
      </form>
      {/* Under the box, which mustn't move as the first letter takes the notice away. */}
      {refusedFor === tenantSlug && (
        <DismissibleNotice role="note" variant="info" Icon={InfoIcon}>
          {t("search.notKept")}
        </DismissibleNotice>
      )}
      <SearchResults
        tenantSlug={tenantSlug}
        reads={reads}
        names={names}
        asked={asked}
        searched={!edited && address !== left}
        onChange={changeFilters}
      />
    </div>
  )
}
