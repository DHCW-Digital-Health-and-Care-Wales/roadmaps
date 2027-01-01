import { queryOptions, type QueryClient } from "@tanstack/react-query"

import { apiSessionOf, type AuthClient } from "@/domain/auth/auth-client"
import type {
  ItemsAtRevision,
  OrganisationItemsRepository,
} from "@/domain/roadmap/organisation-items-repository"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { tenantQueryKey } from "@/features/auth/auth-scoped-queries"
import {
  cachedRoadmaps,
  JOIN_READ,
  roadmapKeysFor,
} from "@/features/roadmaps/hooks/roadmap-queries"
import { accessRefusal, isAppError, isUnauthenticated } from "@/lib/errors"

// Every item a search looks in (STY-320), held in the query cache under its tenant, so a
// sign-out, another person and a lost tenant take it, and never in the browser's storage.

/** Each roadmap's items as last read, by `Roadmap.itemsLocation`. */
export type OrganisationItems = ReadonlyMap<string, ItemsAtRevision>

/** Where `searchKeysFor` names the tenant, as `tenantQueryKey` does. */
const TENANT_AT = 2

/** The query keys of one tenant's search, under the tenant's own root. */
export function searchKeysFor(tenantSlug: string) {
  const all = [...tenantQueryKey(tenantSlug), "search"] as const
  return {
    all,
    items: () => [...all, "items"] as const,
    /** When the items may be read again after a failure, by `Date.now()`. */
    retryAt: () => [...all, "retry-at"] as const,
    /** How many results each search has been asked to show. */
    shown: () => [...all, "shown"] as const,
  }
}

/** How many roadmaps' items are read at once, and the wait before the next few (S15). */
const READ_AT_ONCE = 3
export const BETWEEN_READS_MS = 1_000

/** The wait before a failed read is tried again, twice as long the next time (S8). */
const FIRST_RETRY_MS = 2_000
/** Up to this much longer, so that tabs refused together don't all ask again together. */
const RETRY_SPREAD_MS = 1_000

/**
 * What holding `held` beside `roadmaps`, the list as last read, leaves to do: the roadmaps
 * saved since their items were read, or never read, and the items of roadmaps gone from
 * the list. Publishing leaves `savedRevision` alone, so a roadmap only published is neither.
 */
export function itemsBehind(
  roadmaps: readonly Roadmap[],
  held: OrganisationItems,
): { readonly due: readonly Roadmap[]; readonly gone: readonly string[] } {
  const listed = new Set(roadmaps.map(({ itemsLocation }) => itemsLocation))
  return {
    due: roadmaps.filter(({ itemsLocation, savedRevision = 0 }) => {
      const items = held.get(itemsLocation)
      return items === undefined || savedRevision > items.revision
    }),
    gone: [...held.keys()].filter((location) => !listed.has(location)),
  }
}

/** Resolves after `ms`, or rejects at once as `signal`, if given, aborts. */
function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer)
      reject(signal?.reason as Error)
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", stop)
      resolve()
    }, ms)
    signal?.addEventListener("abort", stop, { once: true })
  })
}

/**
 * Brings what is held up to date with the roadmaps list, a few roadmaps at a time with a
 * wait between, keeping each few as they answer. A failure worth trying again ends it
 * there, so that the wait before the next read holds back the rest as well; any other
 * is that roadmap's alone, thrown once the rest are read.
 */
async function readChanged(
  client: QueryClient,
  tenantSlug: string,
  listItemsOf: OrganisationItemsRepository["listItemsOf"],
  signal: AbortSignal,
): Promise<OrganisationItems> {
  const key = searchKeysFor(tenantSlug).items()
  const held = () =>
    client.getQueryData<OrganisationItems>(key) ??
    new Map<string, ItemsAtRevision>()
  // Each read once at each save, whatever it answers.
  const tried = new Set<string>()
  // With no list to go by, nothing held is known to be out of date, or gone.
  const behind = () => {
    const roadmaps = cachedRoadmaps(client, tenantSlug)
    return roadmaps ? itemsBehind(roadmaps, held()) : { due: [], gone: [] }
  }
  const nextFew = () =>
    behind()
      .due.filter((roadmap) => !tried.has(saveOf(roadmap)))
      .slice(0, READ_AT_ONCE)
  const failures: Error[] = []

  let few = nextFew()
  while (few.length > 0) {
    for (const roadmap of few) tried.add(saveOf(roadmap))
    const read: [string, ItemsAtRevision][] = []
    const refused: Error[] = []
    await Promise.all(
      few.map(async ({ itemsLocation }) => {
        try {
          const items = await listItemsOf(itemsLocation, { signal })
          read.push([itemsLocation, items])
        } catch (error) {
          // A session that has ended is reported at once, whatever the others are doing.
          if (isUnauthenticated(error)) throw error
          refused.push(error as Error)
        }
      }),
    )
    // Nothing is kept for a session, or a tenant, that has been let go of.
    signal.throwIfAborted()
    client.setQueryData<OrganisationItems>(
      key,
      (before) => before && new Map([...before, ...read]),
    )
    const ending = refused.find(isRetryable)
    if (ending !== undefined) throw ending
    failures.push(...refused)
    if (nextFew().length > 0) await wait(BETWEEN_READS_MS, signal)
    few = nextFew()
  }

  if (failures.some((error) => accessRefusal(error) === "not-found")) {
    // Gone since the list was read, which says so once it is read again.
    void client.invalidateQueries(
      { queryKey: roadmapKeysFor(tenantSlug).list() },
      JOIN_READ,
    )
  }
  const [failure] = failures
  if (failure) throw failure
  const gone = new Set(behind().gone)
  return new Map([...held()].filter(([location]) => !gone.has(location)))
}

/** A roadmap as of its latest save. */
function saveOf({ itemsLocation, savedRevision = 0 }: Roadmap): string {
  return `${itemsLocation}@${String(savedRevision)}`
}

/** What is out of date, as text that changes only when that does; `""` for nothing. */
export function behindKey({
  due,
  gone,
}: ReturnType<typeof itemsBehind>): string {
  return [...due.map(saveOf), ...gone].join(" ")
}

function isRetryable(error: unknown): boolean {
  return isAppError(error) && error.retryable
}

/**
 * Every item of the tenant. The first read is of them all; each later one, whatever asks
 * for it, reads only what the roadmaps list says has changed. Nothing makes the items stale
 * by age (S9), and they are kept for as long as the session and the tenant are.
 */
export function organisationItemsQueryOptions(
  repository: OrganisationItemsRepository | null,
  tenantSlug: string,
) {
  const keys = searchKeysFor(tenantSlug)
  const queryKey = keys.items()
  return queryOptions({
    queryKey,
    queryFn: async (context): Promise<OrganisationItems> => {
      if (!repository) throw new Error("No items outside a tenant")
      const { client } = context
      // Here, and not as the query's `retryDelay`, so that it holds for a reader who leaves
      // the results and comes back, or searches again, before it is over.
      const early =
        (client.getQueryData<number>(keys.retryAt()) ?? 0) - Date.now()
      if (early > 0) {
        // This read, for as long as someone is on the results and nothing has ended it.
        const wanted = () =>
          client
            .getQueryCache()
            .find({ queryKey, type: "active", fetchStatus: "fetching" })
            ?.promise
        const read = wanted()
        await wait(early)
        if (read === undefined || wanted() !== read) {
          throw new Error("The items are no longer wanted")
        }
      }
      const failures = client.getQueryState(queryKey)?.fetchFailureCount ?? 0
      // Noted as each read is refused, as its reader may leave before the others answer.
      const noting = async <T>(answer: Promise<T>): Promise<T> => {
        try {
          return await answer
        } catch (error) {
          if (isRetryable(error) && client.getQueryState(queryKey)) {
            client.setQueryData(
              keys.retryAt(),
              Date.now() +
                FIRST_RETRY_MS * 2 ** failures +
                Math.random() * RETRY_SPREAD_MS,
            )
          }
          throw error
        }
      }
      if (client.getQueryData(queryKey) === undefined) {
        // Without the signal, which would end the read as the reader opens a result: one
        // who comes back joins it, rather than ask again while the API is still answering.
        return noting(repository.listAllItems())
      }
      const listItemsOf: OrganisationItemsRepository["listItemsOf"] = (
        ...args
      ) => noting(repository.listItemsOf(...args))
      return readChanged(client, tenantSlug, listItemsOf, context.signal)
    },
    staleTime: Infinity,
    gcTime: Infinity,
    retryDelay: 0,
  })
}

/** Lets go of all that is held for a search of any tenant but `tenantSlugs` (S11). */
export function keepOnlySearchesOf(
  client: QueryClient,
  tenantSlugs: readonly string[],
): void {
  client.removeQueries({
    predicate: ({ queryKey }) => {
      const tenantSlug = queryKey[TENANT_AT]
      if (typeof tenantSlug !== "string") return false
      const { all } = searchKeysFor(tenantSlug)
      return (
        all.every((part, at) => queryKey[at] === part) &&
        !tenantSlugs.includes(tenantSlug)
      )
    },
  })
}

/**
 * Lets go of the searches of a tenant as soon as a session check no longer lists it,
 * whatever page is open: a page outside any tenant has no guard, or header, to do it (S11).
 * Returns the unsubscribe function.
 */
export function forgetLostSearches(
  authClient: Pick<AuthClient, "getSnapshot" | "subscribe">,
  client: QueryClient,
): () => void {
  return authClient.subscribe(() => {
    const session = apiSessionOf(authClient.getSnapshot())
    if (!session) return
    keepOnlySearchesOf(
      client,
      session.memberships.map(({ tenantSlug }) => tenantSlug),
    )
  })
}
