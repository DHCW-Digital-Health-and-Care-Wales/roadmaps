# Copy patterns

The shape each surface takes, with a complete example to start from. Every
example is live copy from `apps/editor/src/i18n/locales/en.ts` — grep for the key to see it
in context.

## Connect prompt

**Shape:** what the app does → what connecting does. One button, the verb and
its object.

```
landing.tagline   A simple way to explore and manage your product roadmaps.
landing.accessNote  You'll need to connect Google so the app can load your roadmaps.
auth.connect      Connect Google
```

Say what is needed, not how it works. "Google" is the reader's account; the
protocol is ours.

## Expired session

**Shape:** the fact → the one action. Routine tone; this is not an error.

```
roadmaps.expired.title        Your session has expired
roadmaps.expired.description  Reconnect to Google to load your latest roadmaps.
auth.status.expired           Session expired
auth.reconnect                Reconnect
```

The title states the event; the description gives the action and the benefit.
Cached roadmaps may stay on screen: say what is old only if it matters.

An action pressed after the session expired asks in one dialog, whatever the action:
the same title, then the action (carry on, since the pressed action does) and that
nothing is lost. A Reconnect from it that fails says so under a short title, with the
reason from `auth.errors.*`.

```
auth.reconnectDialog.title        Your session has expired
auth.reconnectDialog.description  Reconnect to Google to carry on. Your changes are kept in this tab.
auth.reconnectDialog.failed       Couldn't reconnect
```

## Access and permission error

**Shape:** what is wrong, in the reader's terms → who fixes it.

```
errors.forbidden                    You don't have access to this spreadsheet. Ask the spreadsheet owner for access.
errors.not-found                    The spreadsheet couldn't be found. Check that it still exists.
errorsApi.forbidden                 You don't have access to this organisation's roadmaps. Ask an admin for access.
roadmaps.writeFailureApi.forbidden  Your role doesn't let you {{action}}. Ask an admin for access.
```

A permission error addresses the reader and never names the permission, the
scope or the status code. Sheets mode names the spreadsheet and its owner,
because the reader can act on them; API mode names the reader's role or access
and sends them to an admin, who can change it.

## Connection and load error

**Shape:** what went wrong → the recovery, if there is one. One sentence; two
only when the second is the action.

```
roadmaps.loadFailed     Couldn't load the roadmaps
roadmaps.refreshFailed  Couldn't refresh the roadmaps
errors.network          Couldn't connect. Check your internet connection and try again.
errors.rate-limited     Too many requests right now. Wait a moment and try again.
errors.unknown          Something went wrong. Please try again.
errors.invalid-response The roadmap data was in an unexpected format.
auth.errors.popup-blocked  Your browser blocked the Google window. Allow pop-ups for this site and try again.
```

"Couldn't", not "failed to": the machine failed, not the reader. Recovery is
imperative. `errors.unknown` is the last resort, never the first choice: add an
`AppErrorKind` and its copy when a failure has its own recovery.

## Empty state

**Shape:** the title names the absence; the description says plainly what it
means, and the action if there is one. No apology, no joke, no exclamation mark.

```
roadmaps.empty.title        No roadmaps yet
roadmaps.empty.description  Roadmaps will show here once they're added.
```

Never promise future behaviour the product has to keep: "we'll let you know as
soon as one appears" is a commitment every later feature inherits.

## Loading

**Shape:** the thing being loaded, then an ellipsis. No personality.

```
common.loading     Loading…
roadmaps.loading   Loading roadmaps…
auth.status.connecting  Connecting…
```

## Page notice

**Shape:** one sentence, about 80 characters, confirming what the reader just
did, or what blocked it, as a callout in view (DHCW's notification banner; there
are no toasts): at the top of the page, or at the foot of the screen for two
outcomes: on a roadmap's page, of publishing its changes, or of publishing or
unpublishing the roadmap; on the shared lists page, of adding or changing an
entry. A failure stays until the next
attempt or the reader dismisses it. A confirmation clears itself after a few
seconds (waiting while it is hovered or focused), or sooner on the next change
or page, so write it to be read at a glance. Only a disconnect is confirmed: a
connect shows itself in the page's roadmaps. A new notice replaces the old one.

```
auth.notifications.disconnected  Disconnected from Google
auth.errors.popup-blocked        Your browser blocked the Google window. Allow pop-ups for this site and try again.
```

A notice that needs its consequence adds a short title and a second sentence:

```
auth.renewal.failed          Couldn't keep you connected
auth.renewal.reconnectLater  You'll need to reconnect when your session ends.
```

A publish's outcome takes this shape: a confirmation says what happened and when
the public sees it; a failure names the step, says why, then that nothing was lost.

```
roadmaps.publish.notice.published   Changes published. The public site shows them after its next nightly update.
roadmaps.publish.notice.failed.publish  Couldn't publish your changes
roadmaps.publish.notice.kept        Your changes are kept in this tab.
```

A query error the page already shows needs no notice. Say it once, where the
reader is looking.

## Edit form

**Shape:** Edit's accessible name adds what is edited ("Edit Minimal card", the
subject in a `sr-only` span after a `{" "}` text node). Labels are the glossary's
field names; in Welsh each says it is the English ("Teitl (Saesneg)"). The confirm
button is **Done**, never "Save", which names the write on a roadmap that is not
published; Cancel leaves the form. A required field's error is an instruction:
`roadmaps.edit.titleRequired` "Enter a title". What holds a pending change is tagged
"Changed"; Undo is "Undo changes" plus its subject. A form in a dialog is headed by
the verb and what it edits ("Edit product details"), as an add dialog is.

## Add dialog

**Shape:** the button that opens it and its heading share their words ("Add a
roadmap"); the confirm button names the write ("Add roadmap"), never "Done", since it
writes at once. A hint says what a value is for, or what it settles for good. A field
that can't be sent is an instruction at the field; a failed write is a notice above
the buttons: the step, then why and who can put it right. One line under the fields
says what adding makes public.

```
roadmaps.add.addressHint             Its public address will end “{{address}}”. It can't be changed here later.
roadmaps.add.errors.shortName.taken  This short name is already in use. Choose another.
roadmaps.add.failed.title            Couldn't add the roadmap
roadmaps.add.note                    It starts not published, with no items. The public site doesn't show it until you publish it.
roadmaps.add.added                   {{title}} was added. It isn't published yet.
```

## Pending add

**Shape:** an add that waits for a publish keeps the add dialog's opener, heading and
confirm button ("Add an item", "Add item"). A second confirm button names what follows
it ("Add and start another"), and the dialog then says what was added. The line under
the fields names the button that publishes it, as this roadmap's page words that button.
What was added is tagged "New" where a change is tagged "Changed", and "Remove" plus its
subject takes the place of "Undo changes". An empty state that holds the opener says
what to add.

```
roadmaps.edit.addItem.note.publish  It stays unpublished until you choose “Publish changes”.
roadmaps.edit.addItem.note.save     It isn't saved until you choose “Save changes”.
roadmaps.edit.addItem.added         “{{title}}” was added.
roadmaps.items.empty.description    Add what the product is doing now, next and later.
```

## Quick add

**Shape:** a control repeated in each placement keeps the page opener's words ("Add an
item"; in an empty placement "Add the first item", in place of "No items"). An sr-only
continuation names its placement, so each control's name is unique on the page ("Add an
item to Next"). The field it opens is named for what it holds and where ("Title of a new
item in Next"), with no placeholder or hint, and confirmed by the bare verb ("Add").
Each add is announced as the pending add's confirmation is, with its placement added,
the field staying open for the next.

```
roadmaps.items.quickAdd.first  Add the first item
roadmaps.items.quickAdd.to     to {{placement}}
roadmaps.items.quickAdd.field  Title of a new item in {{placement}}
roadmaps.items.quickAdd.added  “{{title}}” was added to {{placement}}.
```

In Welsh, what is added or placed goes "o dan" its placement ("o dan {{placement}}",
as `roadmaps.edit.placedIn`); a move goes "i" it (`roadmaps.edit.movedTo`).

## Move menu

**Shape:** a button that names its verb and, for assistive technology, its subject
("Move Online booking"), opening a menu headed "Move to" that lists each other place by
the heading the page shows it under, in page order. The edit form's choice is labelled
"Horizon or section", with no "(Saesneg)" in Welsh since it is not English text; an
unplaced item's choice starts on "Choose a horizon or section", which can't be chosen
again.

Above "Move to", an item in a placement of two or more has its position as a heading,
in numerals ("In Now: 4 of 4"; in Welsh the heading alone, "Nawr: 4 o 4"), then where
it can go: "To the top", "Up one", "Down one", "To the bottom". What a move came to is
a status line: the move, then the new position ("Moved up. 3 of 4."; to another
placement, where it lands: "Moved to Later. 2 of 2."; given its first placement,
"Placed in Now. 3 of 3."). A changed order is the placement's, tagged at its heading
("Order changed") with an undo named for what it undoes ("Undo order"), and one line
in "What changes".

```
roadmaps.edit.order.position       In {{placement}}: {{position}} of {{count}}
roadmaps.edit.order.moved.top      Moved to the top. {{position}} of {{count}}.
roadmaps.edit.movedTo              Moved to {{placement}}. {{position}} of {{count}}.
roadmaps.edit.order.changed        Order changed
roadmaps.edit.order.undone         Order of {{placement}} undone
```

## Moved mark

**Shape:** the item last moved carries a label saying how it moved, in the past tense
and with no position, which the status line says: "Moved up", "Moved to the top",
"Moved from Now", "Placed". Where a compact list is too narrow, the label cuts to its
arrow and "Moved", in one key of its own; a label that is no "Moved" and already as
short ("Placed") shows whole.

```
roadmaps.edit.movedMark.up     Moved up
roadmaps.edit.movedMark.from   Moved from {{placement}}
roadmaps.edit.movedMark.short  Moved
```

## Placement navigation

**Shape:** a menu button named for what it does, gaining the place it is at once there
is one ("Jump to", then "Jump to: Later"); each entry names a placement by its page
heading. What an entry shows as marks (its count, a dot while a change is pending) a
screen reader reads as one phrase from one plural key, never pieced together from
visible parts:

```
roadmaps.jumpTo.current             Jump to: {{name}}
roadmaps.jumpTo.target_zero         {{name}}, no items
roadmaps.jumpTo.target_one          {{name}}, {{count, number}} item
roadmaps.jumpTo.targetPending_zero  {{name}}, no items, unpublished changes
roadmaps.jumpTo.targetPending_one   {{name}}, {{count, number}} item, unpublished changes
```

An empty placement still has a count, so both `target` and `targetPending` have
`_zero`.

## Shell navigation

**Shape:** the shell's destinations by the names their pages show: "All roadmaps" for
the list, each roadmap by its title, "Families, categories and organisations"; a
family names its roadmaps' list. A button that hides or shows the navigation names
what pressing it does ("Fold the navigation", "Open the navigation"); a phone's button,
and the drawer it opens, are "Menu", closed by "Close menu". Unpublished changes are
said as a count of roadmaps, beginning with the number the rail shows ("2 roadmaps have
unpublished changes"); a roadmap with some is its title, then "unpublished changes", and
the menu button adds the count to "Menu" while there are any ("Menu, 2 roadmaps have
unpublished changes").

```
layout.navigation.label        Roadmaps
layout.navigation.fold         Fold the navigation
layout.navigation.closeMenu    Close menu
layout.navigation.unpublished  2 roadmaps have unpublished changes
layout.navigation.menuUnpublished  Menu, 2 roadmaps have unpublished changes
roadmaps.navigation.all        All roadmaps
roadmaps.navigation.changed    Product A roadmap, unpublished changes
```

## Navigation search

**Shape:** the box is named for what it searches ("Search roadmaps"), which also names
the rail's spyglass; its placeholder is the bare verb. Nothing found quotes what was
typed, in curly quotes. What a live region says, and nothing shows, is a short fact
with no verb of ours: how many match, beginning with the number, or "Showing all
roadmaps" once the narrowing lets go.

```
roadmaps.navigation.search.label        Search roadmaps
roadmaps.navigation.search.placeholder  Search
roadmaps.navigation.search.clear        Clear search
roadmaps.navigation.search.found        3 roadmaps match
roadmaps.navigation.search.noMatch      No roadmaps match “xyz”
roadmaps.navigation.search.showingAll   Showing all roadmaps
```

## Navigation families

**Shape:** a family's name is its own button, so no verb of ours; the one button over
them says what it does to every family, "Close all" while any is open and "Open all" once
all are closed, and its accessible name adds the noun ("Close all families") so the words
shown are inside it. Where a language cannot continue the visible words (Cymraeg), the
visible label and the name are both whole. A closed family with changes reuses the
roadmap's phrase, "Single Record, unpublished changes". What a live region says is a
short fact: "All families closed".

```
roadmaps.navigation.families.closeAll      Close all
roadmaps.navigation.families.closeAllName  Close all families
roadmaps.navigation.families.openAll       Open all
roadmaps.navigation.families.openAllName   Open all families
roadmaps.navigation.families.allClosed     All families closed
roadmaps.navigation.families.allOpened     All families open
```

## Publish and save

**Shape:** "Publish changes" on a published roadmap, "Save changes" on one that is
not; the count beside it matches ("2 unpublished changes", "1 change to save"). The
check is a question title naming the step ("Publish these changes?"), then what
follows for the public (when the public site shows them, or "nothing will be public"),
then "What changes": each subject by name with its changed fields, then each new item by its
title, with "New item" where an edit's changed fields go, or "New item, title only" for
one with nothing but its title and placement: one line, never a second mark. Its
confirm button repeats the step. "Publish roadmap" lists the same under its sentence
about the changes that go public with it.

The bar pinned at the foot of a roadmap's page shortens its buttons to the verb,
"Publish" (or "Save") and "Discard", each the start of its accessible name, "Publish
changes" and "Discard all changes", so a spoken command finds it (WCAG 2.5.3); the
Welsh keeps the same order ("Cyhoeddi", "Cyhoeddi'r newidiadau").

A refused publish says so in a notice at the foot ("Someone else has changed this
roadmap too", "Nothing was published.") whose button names the next step, "Review
the changes". The review, in a dialog, ends by saying where the reader stands:

```
roadmaps.publish.notice.refused.decided.publish      Every change is decided. Publish when you're ready.
roadmaps.publish.notice.refused.nothingLeft.publish  Every change is decided. Nothing is left to publish.
```

## Destructive question

**Shape:** a question title naming what is lost ("Discard all changes to this
roadmap?"), one line saying it cannot be undone, and a confirm button that repeats
the verb and its object ("Discard all changes"); Cancel is always there. When the
reader chose another action that would lose work, the question offers the safe way
first: Disconnect with changes pending asks "Keep your changes?" with "Keep changes
and disconnect", then "Discard changes and disconnect", then Cancel.

## Timeout warning

**Shape:** a title naming what is about to happen → when, as a countdown →
what follows. Two buttons: the one that keeps the reader working first.

```
auth.sessionWarning.title          Your session is about to end
auth.sessionWarning.endsIn         Your session ends in {{remaining}}.
auth.sessionWarning.afterwards     After that, you'll need to reconnect.
auth.sessionWarning.stayConnected  Stay connected
```

`{{remaining}}` is `formatDuration` (`@/i18n`): "1 minute and 49 seconds",
built from `common.duration.*` plurals, never concatenated.

## Write hold

**Shape:** a dialog over the whole app when a write can't be read back. The
title says what was written, as fact when the write answered ("Your changes were
published"), as possible when its answer was lost ("…may have been published"). One
line says why the page may be wrong and that the reader must refresh first; the only
button is Refresh (Reconnect once the session has ended, with a sentence saying so). A
failed Refresh adds the page's own refresh failure, never a new one.

```
roadmaps.hold.title.landed.publish  Your changes were published
roadmaps.hold.title.lost.publish    Your changes may have been published
roadmaps.hold.description.landed    This page couldn't be updated to show it. Refresh before you carry on.
roadmaps.hold.description.lost      The answer was lost. Refresh to check before you carry on.
roadmaps.hold.reconnect             Reconnect to refresh your roadmaps.
```

## Status label

**Shape:** a short noun phrase or past participle, no full stop. Shown to no one: a
live region tells a screen reader when the connection's state changes.

```
auth.status.ready      Not connected
auth.status.connected  Google connected
auth.status.error      Connection failed
```

## Count and plurals

**Shape:** a number and the noun, pluralised by the catalogue, never by string
concatenation.

```
roadmaps.count_zero   No roadmaps
roadmaps.count_one    {{count, number}} roadmap
roadmaps.count_other  {{count, number}} roadmaps
```

English needs `_one`/`_other` (and `_zero` if zero reads better). Welsh needs all
six categories: `_zero`, `_one`, `_two`, `_few`, `_many`, `_other`, with the noun
mutated after _dau_ (see `roadmaps.count_two` in `cy.ts`). Always call
`t("roadmaps.count", { count })`.

A count with a second figure nests the parts' own plural keys, so neither is
concatenated in code:

```
roadmaps.countWithUnpublished   $t(roadmaps.count, …), $t(roadmaps.unpublishedCount, …)
                                → "3 roadmaps, 1 not published"
```

## Card badge and facts

**Shape:** a badge is a short noun phrase for a state the reader must not miss
("Not published"), never colour alone; a fact line is a label and its value in one key
(`roadmaps.facts.productLead`: "Public product lead: {{name}}"), shown only when the roadmap has
it, so no card carries an empty label. A date is written out from the catalogue's month
names (`formatCalendarDate`), never numerically.

A list of facts is named for what it holds ("Roadmap details"), not after a control
beside it; a fact whose value could be read as something else leads with its label
("Status:"), so a status of "Beta" is not taken for the service's phase banner.

## Accessible names

`aria-label`, `title` and `alt` are copy too, and go through `t()`. Describe the
control's purpose, not its look: `theme.switchToDark` ("Switch to dark theme"),
not "Moon icon". The language switcher's accessible name must contain its visible
text ("Language English"). A string read only by assistive technology follows the
same voice and the same en/cy parity.
