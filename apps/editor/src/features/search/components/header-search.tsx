import { useQueryClient } from "@tanstack/react-query"
import { useEffect, useEffectEvent, useRef, useState } from "react"
import { flushSync } from "react-dom"

import { focusMain } from "@/components/layout/main-focus"
import { useMediaQuery, WIDE_DESKTOP_WIDTH } from "@/lib/use-media-query"

import { keepOnlySearchesOf } from "../organisation-items"
import {
  keepOnlyRecentSearchesOf,
  rememberSearch,
  type SearchOwner,
} from "../recent-searches"
import { useOpenSearch } from "../search-address"
import { useSearchShortcut } from "../search-shortcut"
import { useSearchOwner } from "../use-search-owner"
import type { BoxRow } from "./box-rows"
import { SearchBox, type SearchBoxProps } from "./search-box"
import { SearchDialog } from "./search-dialog"

/**
 * The header's search of the organisation in view (STY-320 S1), in API mode alone: a box
 * from 1,280 px, and on a narrower window a button that opens the box over the page. Either
 * lists, under the box, somewhere to go and then what is typed finds (STY-323). What was
 * typed goes with a change of person or organisation (S11).
 */
export function HeaderSearch() {
  const owner = useSearchOwner()
  return (
    owner && (
      <TenantSearch
        key={JSON.stringify([owner.tenantSlug, owner.personId])}
        {...owner}
      />
    )
  )
}

function TenantSearch({ tenantSlug, personId }: SearchOwner) {
  const owner = { tenantSlug, personId }
  const client = useQueryClient()
  const openSearch = useOpenSearch(tenantSlug)
  const wide = useMediaQuery(WIDE_DESKTOP_WIDTH)
  const [typed, setTyped] = useState("")
  const [open, setOpen] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    keepOnlySearchesOf(client, [tenantSlug])
    keepOnlyRecentSearchesOf({ tenantSlug, personId })
  }, [client, tenantSlug, personId])

  const show = () => {
    // eslint-disable-next-line @eslint-react/dom-no-flush-sync -- A phone opens its keyboard only for a box focused within the press.
    flushSync(() => {
      setOpen(true)
    })
    inputRef.current?.focus()
  }
  useSearchShortcut(show)

  // Open as the window crosses that width, it stays open, and focus goes with it.
  const followFocus = useEffectEvent(() => {
    if (open) inputRef.current?.focus()
  })
  useEffect(() => {
    followFocus()
  }, [wide])

  const leave = (searched: string | undefined) => {
    if (searched !== undefined) rememberSearch(owner, searched)
    setTyped("")
    setOpen(false)
    // To the page that opens: the box may close, and may be over it.
    focusMain()
  }
  const box: SearchBoxProps = {
    owner,
    typed,
    onTypedChange: setTyped,
    open,
    onOpenChange: setOpen,
    onSearch: () => {
      openSearch(typed)
      leave(typed)
    },
    onChoose: ({ searched }: BoxRow) => {
      leave(searched)
    },
    ref: inputRef,
  }

  return wide ? (
    <SearchBox {...box} className="w-80 2xl:w-96" />
  ) : (
    <SearchDialog {...box} onPress={show} />
  )
}
