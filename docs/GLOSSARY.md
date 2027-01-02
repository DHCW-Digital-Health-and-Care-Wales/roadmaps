# DHCW Roadmap Editor

The shared vocabulary for Product Leads managing their public-facing roadmaps.
Interface copy speaks the user's words below; code speaks the same words, and data-source
words stay inside infrastructure (ADR-002). The editor has two data sources: a Google
spreadsheet (Sheets mode) and the PostgreSQL-backed API (API mode). Terms marked
_(planned)_ name things the product brief describes and the code does not have yet; terms
marked _(API only)_ name what the API stores and the editor does not yet use.

## Contents

- [People](#people): Product Lead, Public reader, Public site
- [Roadmaps](#roadmaps): Roadmap, Short name, Horizon, Placement, Roadmap item, Tag,
  Pending edit, Publish, Save, Conflict, Roadmap list, Product family and more
- [Data source](#data-source): Data source, Roadmap repository, Connected spreadsheet,
  Roadmap index, Worksheet, Item ID
- [Tenancy and history](#tenancy-and-history): Tenant, Membership, Sign-in identity,
  Admin, Viewer, Assignment, Assigned lead, Scratch, Your private edits, Draft,
  Change set, Save note, Snapshot, Version history, Publication, Published versions,
  Unpublished draft changes, Retired
- [Connection](#connection): Connection, Session, Expired session, Renew, Access token
- [Problems](#problems): Problem kind, Retryable problem, Forbidden
- [Languages](#languages): Supported language, Catalogue, Endonym
- [Delivery](#delivery): Record, Story, Defect, Chore, Epic, Idea, Owner

## Language

### People

**Product Lead**:
A DHCW member of staff who leads one or more products and manages their roadmaps in
this tool; a product may have several. The primary user
(`docs/backlog/personas/product-lead.md`). A roadmap names its public product lead as
free text, separately from its assigned leads. In Sheets mode the app does not know which Product Lead is using it; in API mode a
Product Lead is a signed-in member holding a tenant's Product Lead role, who adds
roadmaps and edits those they hold an assignment for (ADR-019).
_Avoid_: Product owner, admin, editor

**Public reader**:
Anyone who reads a roadmap on the public site: first health boards and Welsh Government
stakeholders, then DHCW staff, then patients and the public
(`docs/backlog/personas/public-reader.md`). They never use the editor, but every roadmap
item is written for them.
_Avoid_: Customer, end user

**Public site**:
The separate app (`apps/public-site/`) that reads the shared data source and shows
published roadmaps to public readers. This tool never renders it.
_Avoid_: Viewer (a role in this tool), front end, website

### Roadmaps

**Roadmap**:
A product's public plan, in the Now / Next / Later format, managed by its Product Lead.
Each roadmap is one row of the **roadmap index** (ADR-009). Its identity is its **short
name**, which outlives the data source. Its title is the name of the product it is for,
so the editor labels it "Product name" (STY-065). A Product Lead adds one from the
roadmap list; it is written at once and starts not published (STY-040).
_Avoid_: Sheet, worksheet, tab, board

**Product details**:
What a roadmap says about the product it is for: its vision, service description,
family and category. A roadmap's page shows them on request, and the roadmap dialog
edits them with the roadmap's title, status label, public product lead and last updated date
(STY-065).
_Avoid_: About this roadmap

**Short name**:
The name a Product Lead gives a roadmap when adding it, such as "Community Nursing":
the roadmap's identity, never changed in the editor. Its **address**, the end of the
roadmap's address on the public site and here, is the short name in lower case with
hyphens between its words (`community-nursing`); two short names with the same address
are the same. It holds letters, numbers, spaces and hyphens only (STY-040). In the
connected spreadsheet it is the `Sheet` value and the name of the roadmap's worksheet.
An organisation's short name (`Cardiff and Vale`) is another thing.
_Avoid_: Slug, ID, key, sheet name, tab name

**Horizon**:
One of the three groups a roadmap sorts its work into, by how soon it is expected:
**Now** (being worked on), **Next** (coming up) and **Later** (intended, further out).
Horizons are not dates.
_Avoid_: Column, lane, quarter, phase

**Section**:
One of three groups shown around the horizons, shared with the public site: **Recently
delivered**, **Delivered this year** and **Not doing** (ADR-011).
_Avoid_: Horizon, status

**Placement**:
Where a roadmap item appears: one of the three horizons or one of the three sections.
A roadmap item has at most one; an item with none is an **unplaced item** (ADR-011).
A Product Lead moves an item by changing its placement, which never unplaces it
(ADR-014). Code and records use the word; interface copy names the horizon or section
itself.
_Avoid_: Column, lane, status

**Unplaced item**:
A roadmap item with no recognised horizon or section, which the public site does not
show. The editor shows it, flagged, so the Product Lead can place it (ADR-011).
_Avoid_: Draft, hidden item

**Order**:
The sequence a placement's items show in, here and on the public site. A Product Lead
changes it from an item's Move menu, and a changed order is one pending edit of its
placement, whatever number of its items moved (STY-050; ADR-012). Order says nothing
about importance.
_Avoid_: Rank, priority, sort order, row order

**Position**:
An item's place in its placement's order, counted from the top: "4 of 4".
_Avoid_: Rank, row, index

**Roadmap item**:
One piece of work on a roadmap: a title, a description, expected outcomes, tags and any
other details that help a public reader. It fits on one card no bigger than a phone
screen. A **new item** is one a Product Lead has added, with a title and a placement,
and not yet published: a pending edit, which goes last in its placement unless the
Product Lead reorders it (STY-050; ADR-012).
_Avoid_: Ticket, task, feature, epic, story

**Expected outcome**:
The change a roadmap item should bring about for patients, staff or the public, in their
terms rather than as an output delivered.
_Avoid_: Deliverable, benefit, KPI

**Tag**:
A short label on a roadmap item for grouping and filtering, such as a theme or an
audience. In Sheets mode it is free text, and the Product Lead is offered the tags the
roadmap's other items carry; in API mode each tenant keeps one list of tags, which an
item's tags name, matched by name or added to it, and the Product Lead is also offered
the tags the tenant's other roadmaps use. A comma or a line break ends a tag, so
a tag holds neither.
_Avoid_: Label, category, keyword

**Detail**:
One line of the list a roadmap item's card shows under "Details", and the public site
under "What this covers". A detail is nested under the one above it or sits at the top
level; a list has three levels. It is text on one line, which never starts with a
hyphen: in the data source, hyphens at the start of a line are its nesting.
_Avoid_: Bullet, point, sub-item

**Phase**:
A free-text word shown above a roadmap item's title, such as "Discovery" or "Beta",
saying what stage the work is at. Not a roadmap's status label.
_Avoid_: Stage, status

**Organisation**:
One of the NHS Wales bodies a roadmap item's work is for, such as Cardiff and Vale
University Health Board, or **All Wales** for national work; shared with the public
site, which filters by it (ADR-011). Each has a full name, a short name (`Cardiff and
Vale`) and, unless it is All Wales, usually an abbreviation (`CAVUHB`), all in English and
optionally Welsh, and a **key** (`cavuhb`) that never changes, which the public site uses in
its filter addresses. In API mode each tenant has its own list, which its admins add to,
change and retire from (STY-246, STY-275, STY-247). In Google Sheets mode it is the
built-in list, and can't be changed (ADR-014).
_Avoid_: Health board (only some are), customer; code, for the abbreviation (ODS codes are
something else)

**Pending edit**:
An unshared change to a roadmap or item, a new item, a placement's order, or an item
removal, held with its original value for conflict checks (with a removed item's other
changes waiting beneath its removal until undone, STY-070). In Sheets mode it lives in
this browser tab's memory until closing the tab (ADR-012); in API mode it syncs to the
person's private **scratch** and is shown as **your private edits**.
_Avoid_: Unsaved change, draft (an API-mode term)

**Publish**:
In Sheets mode, to write a published roadmap's pending edits to the shared data source in
one step, all or none ("Publish changes"), or to make a roadmap public ("Publish
roadmap", or "Save and publish" with pending edits) for the public site's next nightly
update (ADR-012, STY-035). In API mode, to make a saved **snapshot** of the shared
**draft** the active **publication** shown on the public site after its next update
(ADR-015). **Review changes** compares a saved draft with the published version
before **Publish this draft…**. Without an active publication, **Review draft** opens
the saved version in full. After saving, the banner opens that exact save (using the
same labels today, and **Review the version you saved** once STY-311 lands).
A version opened in full, including from **History**, offers **Publish this version…**.
In API mode, **Save and publish** merges private edits into the shared draft and
publishes the result atomically (STY-217). STY-311 _(planned)_ retires this
shortcut. The save banner leads to separate review and publication (STY-294, STY-300).
_Avoid_: Save (for a published roadmap in Sheets mode, or for making a draft public), sync, push, go live, enable

**Save**:
In Sheets mode, to write the pending edits of a roadmap that is not published: the same
step as publishing, and nothing becomes public until it is published (ADR-012, STY-035).
In API mode, to promote a person's private edits into the shared **draft** ("Save to
shared draft") as a new **snapshot**, with an optional **save note**, without changing
the public site (ADR-015, STY-187).
_Avoid_: Publish (for an unpublished roadmap or an API-mode draft save), store

**Conflict**:
A field, or a placement's order, a co-lead changed in the data source, to a different
value, after the Product Lead loaded what they have edited. Any change a co-lead makes
to a placement's items is one to its order: a reorder, or an item added, moved in,
moved out or removed (STY-050). Any change a co-lead makes to a field of an item the
Product Lead has removed is one to the removal; a reorder alone is not (STY-070).
Publishing stops until, for each conflict, the Product Lead keeps their change or uses
the co-lead's (ADR-012). In API mode, saving merges the person's private **scratch** with
the shared **draft** the same way on the server, stopping only on overlapping edits until
each is decided (ADR-015, STY-187).
_Avoid_: Clash, merge conflict

**Last updated**:
The date a roadmap says it was last updated, which the public site shows. The Product
Lead sets it as a pending edit, or marks it as today when publishing or saving ("Mark as
updated today"); publishing changes it only then. It is never after today, by the
Product Lead's own clock (STY-036). Among the product details the editor labels it
"Roadmap last updated", since it is the roadmap's date, not the product's (STY-065).
_Avoid_: Last modified, published date, last published

**Stale roadmap** _(planned)_:
A roadmap not published for longer than the staleness threshold, suggested as six weeks.

**Item card**:
A roadmap item as the Cards view of a roadmap's page shows it, every field it has under
its label; its size is the budget for the item's text.

**Compact view**:
The second view of a roadmap's page, in which each item is a row under the same headings
that opens in place to its other fields, by its chevron or a press on its text
(STY-069); Cards is the view first seen (STY-067). A
**row** of it is an item shown that way, never an item's position.
_Avoid_: List view, table

**Quick add**:
The "Add an item" control that ends each placement on a roadmap's page, in both views,
and the title field it opens, where a Product Lead types a **new item**'s title and adds
it there, one after another (STY-080). In an empty placement it reads "Add the first
item".
_Avoid_: Inline add, ghost card, placeholder

**Moved mark**:
The edge and label on the item a Product Lead moved last, saying how it moved ("Moved
up", "Moved from Now", "Placed"), until the next move, or until the move is undone,
published or gone from the page (STY-071 S8). Display only: never a pending edit, and
never published.
_Avoid_: Highlight, moved tag (a **tag** is the item's own label)

**Roadmap list**:
The roadmaps available to the user, grouped by product family (families in name order,
then the roadmaps with no family) and sorted by title within each group. In API mode a
Product Lead can switch it to only the roadmaps assigned to them, a flat list sorted by
title that names each roadmap's product family inline instead of under its heading
(STY-196).
_Avoid_: Dashboard, workspace

**Published roadmap**:
A roadmap the public site shows. A roadmap that is not published is still listed here,
marked "Not published" (ADR-009), and a roadmap added here starts that way (STY-040).
A Product Lead publishes or unpublishes it from its page, written at once; publishing
is refused while the public site's nightly update would fail on it (STY-035).
_Avoid_: Enabled, live, public roadmap

**Category**:
An area of care a roadmap belongs to, such as "GP & Community Services", defined once in
the category list; a roadmap may have none, and the public site groups roadmaps by it. In
API mode each tenant has its own list, which its admins add to, rename and retire from
(STY-245, STY-247). In Google Sheets mode the list is the public site's six, and can't be
changed.
_Avoid_: Group, section, tag

**Product family**:
A named group of related products with one colour, such as "Single Record", defined once
in the family list. A roadmap belongs to at most one, and the roadmap list groups
roadmaps under it.
_Avoid_: Programme, portfolio

**Out of step**:
A roadmap whose own copy of its family or category differs from the family or category
list, as after a hand edit to the data source.
_Avoid_: Drift, mismatch

**Status label**:
Free text describing a product's stage, such as "Beta". Shown on the roadmap detail page
in both modes and as a badge on roadmap cards in Google Sheets mode; omitted from API-mode
roadmap cards (STY-189).
_Avoid_: Phase (an item's tag on the public site), state

**Roadmap detail**:
The page for one roadmap, reached from its card or by deep link.
_Avoid_: Roadmap view, sheet page

**Roadmap card**:
A roadmap's entry in the roadmap list, which opens its roadmap detail. Not to be
confused with an item card.

### Data source

**Data source**:
Where roadmaps are read from and published to, hidden behind the roadmap repository,
and shared with the public site, so its format is a contract between the two apps. In
Sheets mode it is one shared Google spreadsheet, which the public site reads; in API mode
it is the PostgreSQL-backed HTTP API, which is expected to replace the spreadsheet.
_Avoid_: Backend, database

**Roadmap repository**:
The single boundary through which the application reads roadmaps, whatever the data
source.
_Avoid_: Sheets client, API service

**Connected spreadsheet**:
The one Google spreadsheet, fixed by configuration, that the data source reads. Only
infrastructure and setup documentation use this term.
_Avoid_: Workbook, file

**Roadmap index**:
The first worksheet of the connected spreadsheet, one row per roadmap, which the editor
and the public site both read (ADR-009). Only infrastructure and setup documentation use
this term.
_Avoid_: Roadmap list (the roadmaps shown to the user), roadmaps tab

**Worksheet**:
A tab of the connected spreadsheet. The first worksheet is the **roadmap index**; each
worksheet it names holds one roadmap's items, found by header rather than position. The
`Template` worksheet shows the permitted columns: the editor copies it to start a
roadmap, reading its header row to check it, and never changes it (ADR-009, ADR-011,
STY-040). Only infrastructure uses this term.
_Avoid_: Sheet (ambiguous with spreadsheet)

**Item ID**:
The column of a roadmap's worksheet holding each roadmap item's identity, which the
editor reads (an item without one has none), adds and fills when it publishes, and
never shows. A new item's is made when the item is added, and written with its row
(ADR-012). Only infrastructure and setup documentation use this term.
_Avoid_: Row number, key

### Tenancy and history

The API's model of who holds what, and of every version (ADR-015, ADR-018, ADR-019);
API mode uses these terms, and Sheets mode has none of them.

**Tenant**:
An NHS Wales organisation that keeps its own roadmaps, lists and people in this tool;
DHCW is the first. Nothing one tenant holds is visible to another.
_Avoid_: Organisation (a body a roadmap item's work is for), account, workspace

**Directory** _(planned)_:
Microsoft's register of people who can sign in with a work account; NHS Wales has one,
shared by all its organisations. Microsoft calls it a tenant, but it never says which of
this tool's tenants someone belongs to (ADR-018).
_Avoid_: Tenant (for Microsoft's), Entra tenant

**Invitation**:
An offer of a membership to one email address, made by a tenant admin (or, for a
tenant's first admin, a platform operator), redeemed by that person signing in with the
link; the only way into a tenant (ADR-018, STY-112).
_Avoid_: Sign-up, registration

**Membership**:
A person's place in one tenant, with the role they hold there; a person can have
memberships in several tenants (ADR-015, ADR-019, STY-103).
_Avoid_: Account, seat

**Sign-in identity**:
One account a person signs in with, at Google or (planned) in the NHS Wales directory,
known by its issuer and that issuer's ID for it, never by email; a person can have more
than one (ADR-018).
_Avoid_: Login, account, user

**Platform operator** _(planned)_:
A DHCW engineer who runs the platform's jobs, such as creating a tenant; holds no tenant
access unless invited like anyone else (ADR-019).
_Avoid_: Admin (a tenant's role), superuser

**Admin**:
A tenant's role that holds every permission but `roadmaps:edit`, and edits every
roadmap (ADR-019; `docs/backlog/personas/tenant-admin.md`).
_Avoid_: Owner, superuser, operator (someone who runs the platform, not a tenant)

**Viewer**:
A tenant's role that reads every current roadmap, draft and history and changes nothing
(ADR-019; `docs/backlog/personas/viewer.md`).
_Avoid_: Reader, guest

**Assignment**:
A Product Lead's right to edit one roadmap. Admins edit every roadmap without one. Not
the roadmap's free-text "Public product lead".
_Avoid_: Ownership, product lead (the public free-text field or the role)

**Assigned lead**:
A Product Lead who holds an active assignment to a roadmap and currently holds
`roadmaps:edit`, able to edit it, add eligible co-leads and unassign themselves.
Separate from the roadmap's free-text "Public product lead" text; Admins edit every
roadmap without being one (ADR-019).
_Avoid_: Owner, maintainer, public product lead

**Scratch**:
A person's own unsaved edits to one roadmap, kept privately on the server until they save
or discard them, or until they expire; never public, never history. Interface copy says
**your private edits**.
_Avoid_: Draft, working copy

**Your private edits**:
A person's changes not yet shared with colleagues, whether held only in this tab or
**saved privately** to their server **scratch** so they can return to them after
reloading or on another device; shown to the signed-in editor alone in the editor bar,
in the combined **Unpublished changes** header banner when the shared draft is also
ahead of publication, on API-mode roadmap cards and in navigation (STY-186, STY-189,
STY-219, STY-249).
_Avoid_: Scratch (in interface copy), unpublished draft changes

**Draft**:
A roadmap's saved content, shared with every member of the tenant; each save adds to it,
and it can stand ahead of the published version shown on the public site.
_Avoid_: Pending edit, working copy, scratch

**Change set**:
One saved step by one person: a save, a publish, a restore, a list or access change.
History is the list of a roadmap's change sets, each saying who, when and what changed.
_Avoid_: Commit, revision (its number), audit entry

**Save note**:
An optional explanation a Product Lead or Admin attaches when saving to the shared draft
or saving and publishing in API mode, visible to every member of the tenant (including
Viewers) in the **Version history**, **Item history** and **Product details history** panels
and on each saved snapshot page, and never on the public site (STY-187, STY-217, STY-229,
STY-188, STY-251, STY-282, STY-289); _(planned)_ notes on standalone
publication and unpublishing (STY-284).
_Avoid_: Commit message, comment, summary

**Snapshot**:
An immutable saved version of a roadmap or a tenant's lists, fixed at the point of a
change set, browsable by save time in **Version history** and addressable read-only by
every tenant member in API mode (STY-184, STY-229, STY-188); authorised publishers can
review and choose any saved snapshot to become the active publication without changing the
shared draft (STY-218). Interface copy says **saved version** (or **version**) and opens
the list via **History** / **Version history** (STY-251).
_Avoid_: Backup, copy

**Version history**:
The panel opened by a page's own **History**, beside a roadmap's or saved snapshot's title in
API mode, or in a roadmap's **Manage** on a phone (STY-316), listing saved versions under **All versions** (by save order) and **Published
versions** (by most recent publication) (STY-188, STY-251).
_Avoid_: Snapshots (in interface copy)

**Item history** / **Product details history**:
The panel opened by **History** on one item, or on the product details, of a roadmap's own
page, a saved snapshot or a comparison, listing the saves that changed it, each with what
changed, and marking the versions on the page, even one that left it alone (STY-282, STY-289,
STY-316). On a roadmap's own page it says where the reader has private edits it doesn't list.
_Avoid_: Audit log, change log

**Publication**:
The active choice of one snapshot — the latest shared draft or an earlier saved version —
for the public site to show without changing the shared draft (STY-185, STY-218).
Unpublishing ends that choice without deleting the roadmap or its saved versions, and
never falls back to an older version (STY-218).
_Avoid_: Release, live version

**Published versions** _(API only)_:
The distinct snapshots ever chosen for publication, including the current one if any,
ordered by most recent publication in the **Version history** panel's **Published versions**
filter (STY-223, STY-188, STY-251). This records what was chosen, not when the public site
showed it.

**Unpublished draft changes** _(API only)_:
The shared draft is a different saved version from the one currently published,
whether someone saved a newer draft or chose an earlier version to publish; shown to every
tenant member, including Viewers, in the roadmap header (as **Unpublished changes** when
the signed-in editor also holds private edits on screen), on API-mode roadmap cards and in
navigation (STY-228, STY-189, STY-219, STY-249).
_Avoid_: Not published (no version is public), private edits

**Retired** _(API only)_:
Of a roadmap or a list entry: taken out of use but kept, with its history and its name,
and able to be reinstated. Nothing a roadmap shows is deleted. An admin retires and
reinstates categories and organisations in the editor (STY-247): roadmaps and items that
have a retired one keep it, the public site included, and nothing else can choose it. Its
name, and an organisation's abbreviation, stay reserved.
_Avoid_: Deleted, archived, removed

### Connection

Plumbing: these terms matter while Google is the data source, and copy keeps them out of
the Product Lead's way. With the API, people sign in and hold a server-side session
instead (ADR-018), and these terms retire with the Sheets adapter.

**Connection**:
The user's authorisation for the app to read and write the data source on their
behalf. It proves access, not identity: the app never knows who the user is.
_Avoid_: Login, sign-in, account

**Connect**:
To grant the app access through Google's consent popup, starting a session.
_Avoid_: Log in, sign in

**Disconnect**:
To end the session, revoking access where possible and forgetting every roadmap read
under it. With pending edits it asks first: keep them for the next connection, discard
them, or cancel (ADR-012).
_Avoid_: Log out, sign out

**Session**:
In Sheets mode, the period during which the app holds a valid access token; it ends by
disconnecting or by expiring. In API mode, the server-side session the API keeps after a
person signs in, held by a cookie page scripts cannot read; it ends on signing out, after
60 minutes idle or 10 hours after sign-in. STY-295 changes the measure of activity
from API requests to deliberate interaction across tabs sharing that sign-in (ADR-018).

**Expired session**:
In Sheets mode, a session whose access token has lapsed or been rejected by the
data source. Reconnect to continue. In API mode, a session that has reached its
idle or absolute limit. The same person signs in again in a new tab to resume
server actions.
STY-295 keeps the local view on expiry and hides it on learning of sign-out
elsewhere or account disablement.
_Avoid_: Logged out, timed out

**Reconnect**:
To connect again after an expired session, usually without a fresh consent screen.

**Renew**:
To extend a session before it ends, in one click ("Stay connected"), without a consent
screen. The roadmaps on screen stay; a renewal that fails leaves the session to expire.
_Avoid_: Refresh (the app holds no refresh token), extend

**Session warning**:
The countdown two minutes before a session ends. Sheets offers to renew or disconnect.
In API mode, the idle warning offers **Stay signed in** or **Sign out**. At the 10-hour
limit only a new sign-in can give more time. STY-295 keeps the idle warning modal
and shows the 10-hour warning without taking focus.
_Avoid_: Timeout, logout warning

**Access token**:
The short-lived credential that lets the app read and write the data source during a
session. It lives in memory only and is never stored, logged or put in a URL.
_Avoid_: Session token, key

**Auth-scoped data**:
Anything read under a session, which is cleared when the session is disconnected and
refetched after it is renewed. Pending edits are not auth-scoped data: Disconnect keeps
or discards them as the Product Lead chooses (ADR-012).

### Problems

**Problem kind**:
The category of a failure to read roadmaps (unauthenticated, forbidden, not found, rate
limited, network, invalid response, invalid data, unknown), from which the interface
chooses its message and whether to offer Retry. _Invalid data_ means the data source
answered but its content is not in the agreed format, so the remedy is to fix it, not to
retry (ADR-009).
_Avoid_: Error code, status

**Retryable problem**:
A problem kind that may succeed if tried again: rate limited, network, or a data-source
failure on its side.

**Forbidden**:
In Sheets mode, the connected account may not read the connected spreadsheet; the remedy
is to ask its owner for access. In API mode, the signed-in person's role in the tenant
does not hold the permission the action needs, or, without `roadmaps:edit-any`, an edit is
to a roadmap they hold no assignment for (`authz.forbidden`, ADR-019); a tenant they are
not a member of answers as not found.
_Avoid_: Unauthorised (a missing or invalid session)

### Languages

**Supported language**:
A language the whole interface is offered in: English (`en`) and Welsh (`cy`).

**Catalogue**:
The complete set of interface copy for one supported language; every catalogue has the
same keys.
_Avoid_: Translation file, strings file

**Endonym**:
A language's name in that language ("English", "Cymraeg"), used by the language switcher.

### Delivery

**Record**:
A backlog item: a story (`STY-<nnn>`), a defect (`DEF-<nnn>`) or a chore (`CHO-<nnn>`),
filed under an epic (`EPC-<nnn>`) or standalone.
_Avoid_: Ticket, issue, task

**Story**:
A record that delivers a user-visible outcome, written as numbered scenarios.

**Defect**:
A record of behaviour that contradicts a written scenario or an ADR.
_Avoid_: Bug report

**Chore**:
A record with no user-facing change, such as a refactor, a dependency or a CI change.

**Epic**:
A group of related records with a shared assessment and sequencing.

**Idea**:
A plain-English product or UX spark (`IDA-<nnn>`) kept in `docs/ideas/` to seed a
future conversation before it is shaped into a backlog record; never selected for
delivery directly.
_Avoid_: Feature request, proposal, specification

**Owner**:
The person who decides product behaviour, accepts ADRs, triages defects and merges PRs.
_Avoid_: Product owner, stakeholder
