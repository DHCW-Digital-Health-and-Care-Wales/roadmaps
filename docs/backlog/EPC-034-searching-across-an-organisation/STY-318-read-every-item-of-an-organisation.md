# STY-318: Read every current item of an organisation from the API

- **Status**: Proposed — what it returns and who may read it are agreed
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-034-searching-across-an-organisation](README.md)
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
