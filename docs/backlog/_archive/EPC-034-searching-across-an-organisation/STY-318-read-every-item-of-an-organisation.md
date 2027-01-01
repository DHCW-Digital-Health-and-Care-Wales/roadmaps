# STY-318: Read every current item of an organisation from the API

- **Status**: Done — `GET …/tenants/{tenantSlug}/items` gives any member every current item, compressed
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-034-searching-across-an-organisation](../../EPC-034-searching-across-an-organisation/README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-015, ADR-017, ADR-019, ADR-020
- **Delivered**: _(PR link in merge history)_

## Summary

Search needs every item in an organisation at once, and today the API gives them one roadmap at
a time. This story adds one read of all the items on current shared drafts, for any member. It
gives nobody anything they can't already open. It leaves out private edits and retired
roadmaps, and takes no search words, so what people look for never reaches the server. Nothing
uses it until `STY-320`.

## Acceptance criteria

### S1: It returns every current item

**Given** an organisation with several roadmaps, some never published
**When** an active member reads the organisation's items
**Then** they get every item on every roadmap's shared draft, each naming its roadmap and
holding what that roadmap's own read gives, in the same shape
**And** the order is the same each time, by roadmap, then as on its page.

### S2: It leaves out what isn't shared

**Given** private edits, a retired roadmap, and an item removed and saved
**When** any member reads the items, whether or not they could open the retired roadmap
**Then** none of these is in the answer.

### S3: Only members of that organisation read it

**Given** someone signed out, someone in another organisation, or a member whose access ended
**When** they ask for it
**Then** they are refused as on the organisation's other reads
**And** a member never receives another organisation's item.

### S4: It takes nothing to look for

**Given** the route
**When** it is called
**Then** it takes no search words, filters or paging, and its log line holds only what every
request's does.

### S5: It stays quick as an organisation grows

**Given** 3,000 items across 100 roadmaps, with tags and organisations
**When** the items are read
**Then** the number of queries doesn't grow with the roadmaps or items
**And** the answer is ready within one second on the development database, and is under 3 MB as
sent.

### S6: An organisation with no items

**Given** an organisation with no roadmaps, or roadmaps with no items
**When** a member reads its items
**Then** they get an empty list.

### S7: It is sent compressed (D6)

**Given** a browser that accepts compressed answers, as every one the editor supports does
**When** it reads the organisation's items
**Then** the answer is compressed, and with S5's 3,000 items is under 1 MB as sent
**And** it keeps the headers every API answer has, `no-store` included, and members with different
roles get the same answer
**And** no other route's answer is compressed, nor this one's refusals, by the API or the load
balancer.

### S8: It says the revision each roadmap was read at

**Given** a colleague who saves a roadmap as the items are being read
**When** the answer arrives
**Then** it names, for each roadmap, those with no items included, the revision its items were read
at, as the roadmap's own read does, so that a caller can tell which are out of date.

## Decisions

- **D1** (owner, 2026-12-30, global search analysis Q8 #a, Q9 #a and Q10 #a): search runs in the
  browser, and leaves out private edits and retired roadmaps. Changes: S2, S4.
- **D2** (owner, 2026-12-30, EPC-034 grilling round 1 Q10 #a): use is measured by counting this
  read in the existing logs.
- **D3** (agent, 2026-12-31): so that the count means something, nothing calls it until someone
  starts a search, and never on a timer (epic, _Freshness_ and _Measuring use_).
- **D4** (agent, 2026-12-31): one answer with no paging, over pages, because the browser needs
  every item before it can count results. An organisation has hundreds of items (ADR-015).
- **D5** (agent, 2026-12-31): the answer has no ceiling, over refusing a large one, because only an
  organisation's own leads can add items and each save names its author. Come back to it if a real
  organisation nears S5's 3 MB.
- **D6** (owner, 2026-12-31, thread on EPC-034): send this read compressed. Adds S7. Its 1 MB is the
  agent's figure and replaces the 3 MB in S5. The epic's _Out of scope_ says when an organisation is
  too big, in place of D5's last sentence.
- **D7** (agent, 2026-12-31): compress this route alone. The size of a compressed answer can leak text
  someone may not read to anyone who can put text of their own beside it. That can't happen here
  while everyone who can write into the answer may read all of it (ADR-019, S2), and it holds one
  organisation and no token. Come back to it if any of those changes. The members read fails the
  test, since it shows email addresses to some and not others.
- **D8** (agent, 2026-12-31): the answer names each roadmap's revision, so that `STY-320` can read
  again only those that changed. Adds S8, so S6's empty list still names the roadmaps there are.

## Starting point

- ADR-020 holds the rules for the API's headers. Add there, on delivery and with the owner's
  agreement, that answers to signed-in people go uncompressed but for this one, at the load
  balancer too. The infrastructure tests already keep its cache to the public read; have them check
  that it compresses nothing.
- _Audited at `a4d228625`._ The API compresses nothing today. The epic's _Out of scope_ has the sizes.
- S7's size depends on how well the test text compresses. Give the 3,000 items text in both
  languages, averaging about 1.2 KB each, that shrinks to about a quarter when compressed, as real
  items do: repeated text shrinks far more and proves nothing.

## Out of scope

- The items of published versions, for searching the public site: `STY-324`.
- Any use of it in the editor: `STY-320`.

## Delivery

`GET /api/v1/tenants/{tenantSlug}/items`, for any active member. Nothing calls it yet.

### Departures

None. Choices the scenarios leave open:

- **The answer is grouped by roadmap**: `{ roadmaps: [{ id, revision, items }] }`, each entry what
  that roadmap's own read gives, with its `id` beside it. `STY-320` S15 replaces one roadmap's items
  and revision together, so it can put that read straight in the entry's place. An item names its
  roadmap by the entry it is in, and a roadmap with no items has an empty `items`.
- **Roadmaps come in the order of the roadmaps list**, by slug.
- **It is compressed with gzip, whatever its size**, and sent whole to a caller that doesn't name
  gzip or refuses it (`gzip;q=0`). `EndpointGZip` (`apps/api/src/roadmaps_api/compression.py`) is given the one endpoint to
  compress, so no other route can be compressed by a setting or a path.
- **Four are built at once in each process**, up to sixteen more wait, holding neither a database
  connection nor a thread, and the next is refused `503`, as when no connection is free. So is one
  person's fourth, so that nobody can take every place (`MAX_TENANT_ITEMS_READS`,
  `MAX_TENANT_ITEMS_HELD`, `MAX_TENANT_ITEMS_HELD_EACH`). Security's review asked what bounded the
  memory of many at once, and nothing did (_Measured_). Answers a slow caller has yet to take are
  outside the limit. Since a wait can last seconds, the read checks
  the caller's membership again in the snapshot it reads, and answers `404` if it has ended.
- **The load balancer's configuration is unchanged.** Google compresses nothing unless asked, and
  the infrastructure test now fails if any backend asks.

### Measured

On the slot's development database, through uvicorn, with 3,000 items across 100 roadmaps, each
item with a tag and an organisation. Their text is pairs of words from the seeded tenants' own
items, in both languages, and the answer averages 1.18 KB an item.

- **Time**: 0.56 s for the first read and 0.40 s in the middle of twelve, whole answer received.
- **Queries**: 12 statements, the same as with no roadmaps. Four read the roadmaps and items, and
  the rest settle who is asking and each transaction's tenant and person.
- **Size**: 3.55 MB before compression and 0.84 MB as sent, which is 24%.
- **Many readers at once** (D5 weighs only who can add items): 60 reads by thirty people arriving at 8 a second, with
  the process held to one processor as a hosted instance is. Unlimited, it reached 661 MB, past the
  512 MB an instance has, and refused eight reads and one of seven saves made meanwhile, the slowest
  of which took 16 s. With the limits, it reached 285 MB, refused 23 reads and no save, and the
  slowest save took 0.8 s and the slowest read 8.1 s. At 4 a second, it refused nothing.

### Contract for dependents

See the epic's
[delivery notes](../../EPC-034-searching-across-an-organisation/delivery-notes.md).

### Scenario evidence

Paths are from `apps/api/tests/integration/`, but for the infrastructure test's.

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S1, S2, S8 | `test_roadmap_items_list.py` (equal to each roadmap's own read; a save between the reads) |
| S3 | `test_authorisation.py` (every role, an ended member, another tenant's, signed out; the cross-tenant sweep) |
| S4 | `apps/api/openapi.json` (no parameter but the tenant's slug); the log line is the one every route shares |
| S5 | `test_roadmap_items_list.py` (queries), _Measured_ (time) |
| S6 | `test_roadmap_items_list.py` |
| S7 | `test_roadmap_items_list.py` (size, headers), `test_authorisation.py` (no other route, no refusal), `infra/modules/edge/tests/edge.tftest.hcl` (the load balancer) |

### Observations

- [experiment:timely-startup-checks] 2027-01-01 STY-318/four-launches counter | delivery agent, Claude Opus 5.6, high | 6893191b4 | read each new worker's status three minutes after its launch | round 1's five, round 2's two, the final pass's two and its recheck's two were each read at about three minutes, round 2's just after a compaction | none, every worker had started | STY-318 Delivery
- [experiment:gate-timing-after-reviews] 2027-01-01 STY-318/gate-held counter | delivery agent, Claude Opus 5.6, high | 6893191b4 | run the gate once the reviews have settled the code | the brief asked for it then; focused suites ran after each round of fixes and the gate waited for the final recheck | no gate was cancelled | STY-318 Delivery
