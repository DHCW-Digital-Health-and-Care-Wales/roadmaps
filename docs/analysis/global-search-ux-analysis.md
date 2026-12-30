# Global search in the Roadmap Editor

**30 December 2026 · Options for discussion · API mode · Base `77e12dea4`**

[Try the five designs](global-search-ux-analysis/options.html). Open the HTML file in
a browser from this checkout. Choose a task under **Try**, then change designs to carry
the same search across. **Start blank** lets you judge how easy each entry point is to
find. Try **Dark** or another role. The controls above the editor belong to the
comparison.

**On a phone**, choose **Desktop** to fit the whole 1360 px editor across the screen.
Choose **2× fit** or **Actual size** and swipe sideways to inspect a detail. The
comparison controls stay at phone size. **Auto** follows the available width and
**Phone** caps the editor at 390 px on wider screens.

**My recommendation is A into B.** Give someone who remembers a title a short route
straight to it. Give someone asking a question across products a full list they can
narrow, leave and come back to. Try C with people who do that regularly. Test E for
shortcuts before letting actions compete with content in D.

## What already exists

The live backlog, archive, ideas, UX analyses and open PRs contained no equivalent
Global Search feature. [IDA-010](../ideas/IDA-010-search-and-filter-by-tags-across-an-organisation.md)
already proposes the cross-roadmap tag journey. STY-252 and STY-253 supply shared tag
vocabulary. [EPC-014](../backlog/_archive/EPC-014-a-navigation-that-scales/README.md)
and [the sidebar study](navigation-sidebar-ux-analysis.md) cover narrowing navigation
by roadmap title or family. Item text, tags and leads were explicitly left out.
STY-219 also lets people find roadmaps with changes.

Keep the sidebar useful for switching within a family. Try **Filter roadmaps** there
and **Search DHCW** in the header. Filter the sidebar to **Citizen Services**, then
look for **prescribing** in the header. A narrowed sidebar or **Assigned to you**
should never silently narrow a search across the organisation. If people pick the
wrong field, try one header entry with an explicit Roadmaps filter before removing
local navigation.

## Walkthroughs

These are hypotheses from the [Product Lead](../backlog/personas/product-lead.md),
[Viewer](../backlog/personas/viewer.md) and [Tenant Admin](../backlog/personas/tenant-admin.md)
personas. The results below come from exercising the prototype with invented data.
No staff usability sessions have taken place.

### Find one item before a meeting

Carys remembers an appointment reminder but several products have similar titles.
Try [A](global-search-ux-analysis/options.html#A) with **appointment**. Five suggestions
out of eleven matches include both a roadmap and items. Read the parent, horizon and
roadmap publication state. Press ↓ five times and Enter to open **Hospital appointment reminders**,
then go back. Compare with submitting the same words in [B](global-search-ux-analysis/options.html#B)
and scanning descriptions. Can Carys tell it apart from the confirmation alert on
Patient messaging? Can she tell which roadmap she can edit? Try the same as Huw,
a Viewer, on a phone.

A is strongest when the title is distinctive. A result can also match body text
outside the top five. Enter without a selection opens all results. A first-hit default
would make it too easy to open the similarly named product instead. On a real phone
check how many rows remain above the software keyboard and keep the route to all
matches reachable. The viewport controls simulate layout, without a software keyboard.

### Answer a cross-product question

Huw wants to brief colleagues on Welsh language work coming next. In B, search
**Welsh** first. Compare mentions in titles, tag names and prose with the exact tag
`tag:"Welsh language"`. Four items on four roadmaps use that tag. Choose **Next** under
**Filters** to get two, open one, then **Back to results**. Check the search,
filters and reading position. The roadmap state describes the roadmap as a whole.
It cannot say whether an individual item is already public.

Compare the same question three ways. Use B's filters, type
`tag:"Welsh language" horizon:Next`, then try [C](global-search-ux-analysis/options.html#C)
with **Clear all**, **Tag**, **Welsh language**, **Add condition**, then **Horizon**,
**Next**, **Add condition**. **Edit as text** and **Use the form** should preserve
meaning. Replace the horizon with a second tag, **Accessibility**, to find two items
carrying both tags. An “any tag” option would answer a different question and needs
its own visible grouping. The sample only implements “all”.

For recovery, try `title:appointment horizon:Later`. Remove Later to see six title
matches, including a roadmap. Compare that with `tag:`, which needs a value.
An incomplete expression, an empty result and a service failure need different help.
On failure, preserve the expression, offer retry and avoid claiming zero matches.
The prototype only simulates the first two.

### Find a colleague or check which products use a name

Search **Carys**. Open the person, follow one of three assignments and check who else
leads it. Compare `lead:"Carys Evans" type:Roadmap`. The first finds a colleague,
the second finds their products. The public product lead text can name a team and
cannot establish assignments. Members' email addresses, invitation details and
last sign-in times have no part in global results.

Gareth, an Admin, can search **Cardiff** to find an organisation alongside the
items that reference it, or **Gwasanaethau** to find Citizen Services via its Welsh
name. Follow the list entry to its uses. Compare **Welsh language** as a tag entry
with **Welsh** as free text. Search is a way to investigate usage. Keep the
[existing impact review](shared-lists-ux-analysis.md) before changing a shared list.
It can include pinned publications the search does not cover.

### Go straight to a task

Compare [D](global-search-ux-analysis/options.html#D) and
[E](global-search-ux-analysis/options.html#E) with **NHS Wales App**. In D the first
Enter opens history. In E it opens the roadmap. Ask which the person expected before
they press it. In E choose **Commands** or type `> history`. Compare the direct
shortcut with picking a roadmap after **Open version history**. Try **Escape** to step
back. Ctrl or Cmd + K opens or focuses search. The visible control is always available.

Try `> add` as Carys, Gareth and Huw. Carys can choose from three roadmaps, Gareth
from seven, Huw sees no add action. Only Gareth gets **Invite a member**. Choosing
a task stops at the form or destination. No command publishes, discards, saves,
sends an invitation or changes access. **Open Members** and **Browse shared lists**
illustrate shortcuts into filtered results. Their value depends on how hard those
destinations are to reach already.

## Scope and feasibility

- **Search one organisation at a time.** This is the signed-in editor, with no change
  to Sheets, the public site or stored data. Start with the latest shared draft of each
  active roadmap, including never-published roadmaps. Show the matched save and explain
  why it might differ from the public site or from the lead's own editing view. Leave
  private edits, retired roadmaps and historical versions out. A published-only search
  would need to read the pinned version, including its older wording. Filtering current
  text to roadmaps that happen to be published gives the wrong answer.
- **Protect every part of a result.** Apply the same visibility checks before snippets,
  suggestions, counts and commands. Recheck when opening. Clear queries, responses and
  selection on a change of person or organisation. Ignore late replies. Keep free text
  out of URLs, analytics and logs. Use in-memory return state initially. See
  [ADR-015](../adr/ADR-015-the-roadmap-database-is-postgresql-tenant-scoped-and-versioned.md),
  [ADR-018](../adr/ADR-018-sign-in-through-the-api-with-a-server-side-session.md)
  and [ADR-019](../adr/ADR-019-the-api-authorises-every-route-from-a-permission-catalogue-in-code.md).
- **The data is split across reads.** The [editor contract](../../packages/api-types/src/generated/types.gen.ts)
  lists roadmaps, assignments, members, tags and reference lists. Items are read by
  roadmap. There is no organisation-wide item search. Searching just the roadmaps
  opened this session would miss results. A bounded server search should return
  ranked matches, parent context and consistent totals without opening every roadmap
  in the browser. Test response times and cancellation with typical and large portfolios
  before promising suggestions on every keystroke. Fall back to explicit submission
  if interactive search is too slow.
- **Landing matters.** The [roadmap route](../../apps/editor/src/routes/$tenantSlug/roadmaps.$roadmapId.tsx)
  takes a roadmap ID. Reaching a specific card needs a way to reveal its placement,
  scroll and move focus. Verify the matching version and item on arrival, including
  when local edits hide it. If it moved, reveal the new location. If removed or
  unavailable, explain and retain a way back. Member and list rows need similar
  targets. Honour existing unsaved-work prompts. Do not navigate away on a highlight.
- **Matching in this sample.** Plain terms match across a record's own title, alternate
  name, description, tags and organisation where present. Phrases use double quotes.
  Exact, prefix and other title matches precede body matches. Case and accents are
  ignored. **Words** requires every word in any order. **Exact phrase** keeps words together. `title:` narrows to names, `type:` to a kind. `roadmap:` and `lead:`
  apply to roadmaps and their items. `tag:`, `horizon:` and `organisation:` apply to
  items. Named filter values are exact. The builder shows the vocabulary. Decide
  whether to include outcomes, detailed text, other placements, abbreviations and
  Welsh aliases for filter names. Search both languages and show the matching text
  with its language as [ADR-008](../adr/ADR-008-internationalisation-english-and-welsh.md)
  requires. The demo uses English controls and selected Welsh content.
- **Prototype boundary.** Seven example roadmaps and fourteen items adapt the
  [shared cast](roadmap-drafting-and-publishing-ux-sample-world.md) with invented
  content and states. The shell follows the running editor in light and dark styles.
  Unrelated controls are illustrative. Detail views are abbreviated and all interaction
  stays in the page. Production needs native navigation and Back, keyboard and screen
  reader testing of selection, result announcements and focus return, Welsh review,
  loading and retry states, pagination and checks for access changes.

## Options

| Option            | Where it earns its place                                  | Cost to test                                                      |
| ----------------- | --------------------------------------------------------- | ----------------------------------------------------------------- |
| A · Instant       | Recognise a title without leaving work                    | A short list can hide less obvious matches and cover the page     |
| B · Results page  | Compare context, narrow and return to a list              | An extra step for a known destination                             |
| C · Advanced      | Build repeatable conditions and learn the text equivalent | A separate screen and explicit Add step for each condition        |
| D · Mixed palette | Discover actions without knowing shortcuts                | A command can take the first position from the expected result    |
| E · Command mode  | Predictable content search and fast repeat tasks          | People may never discover mode switching or remember the shortcut |

## Recommendation

Test A with B as its full results view, keeping visible filters for common questions.
Let a person learn text shortcuts by seeing what the controls generate. Retain C
only if people need conditions they struggle to express on B. For occasional users,
a persistent search entry and useful destinations are likely to matter more than
shortcut speed. Try E with frequent editors and Admins. A palette earns its place if
they can reach the right task faster on a second visit without sending occasional
users to the wrong destination.

Run the tasks first without hints, then swap the order of designs for the next
participant. Record the first selection, whether the person can explain the scope
and publication state, wrong turns, recovery, and whether they can repeat a search
or command unaided. Include a Welsh-language task, a phone with its keyboard open
and someone navigating by keyboard or screen reader. Let those observations narrow
the designs before writing an epic or stories.

## Decisions needed

| Question                                       | Starting point to test                                                                                      |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Which entry and destination should be primary? | A with Enter or See all into B, keeping the sidebar local                                                   |
| Which content is most valuable?                | Roadmaps, items and tags first. Test people, assignments and reference entries against directory navigation |
| What version should a match describe?          | Latest shared draft, explicitly labelled. Test demand for a separate published search                       |
| How much query language is useful?             | Plain terms, quotes and visible filters with equivalent field syntax. Test C for repeated complex work      |
| Do commands justify another mode?              | Compare D and E against existing navigation. Prefer E if repeat use warrants it                             |
| How long should searches last?                 | Through an in-app return in the same session and organisation. Leave sharing and saved searches undecided   |
