/** The six stories, what was agreed about them, and how a brief passes both on. */
import { bounded } from "../../../kits/words.ts"
import { HANDOFF, OPUS, ownsQueue, directives } from "../t3-calls/lanes.ts"

const EPIC = "EPC-027-editor-roadmap-editing-on-the-api"
const LIVE = `docs/backlog/${EPIC}`
const ARCHIVE = `docs/backlog/_archive/${EPIC}`

interface Story {
  title: string
  dependsOn: string
  summary: string
  then: string
}
const stories: Readonly<Record<string, Story>> = {
  304: {
    title: "See what publishing would change before confirming it",
    dependsOn: "none",
    summary:
      "The dialog that confirms publication names the snapshot and not what differs from the public one.",
    then: "it lists what would be added, changed and removed, above its buttons.",
  },
  305: {
    title: "Say Read only in plain words",
    dependsOn: "none",
    summary:
      "A roadmap that someone may read and not change shows only an icon beside its title.",
    then: "the words **Read only** stand there, in English and Welsh.",
  },
  303: {
    title: "Lay out the top of a snapshot by what each control does",
    dependsOn: "none",
    summary:
      "The controls above an older snapshot take up a third of a phone's screen.",
    then: "they fit on two rows at 320 px, with the one that goes back first.",
  },
  307: {
    title: "Read the history with one bar of controls",
    dependsOn: "STY-303",
    summary:
      "The filter, the count and the button for older snapshots sit in three places.",
    then: "they are one bar above the list, at every width.",
  },
  308: {
    title: "Keep only the controls a reader needs on screen",
    dependsOn: "STY-307",
    summary: "The bar of STY-307 scrolls away with the list.",
    then: "the bar stays at the top of the panel, and nothing else does.",
  },
  306: {
    title: "Name a roadmap's More menu for what it holds",
    dependsOn: "none",
    summary: "The menu is called **More**, which says nothing of what it does.",
    then: "it is called **Manage**, in English and Welsh.",
  },
}
export const ORDER = ["304", "305", "303", "307", "308", "306"] as const
const titleOf = (id: string) => `STY-${id}: ${stories[id]?.title ?? ""}`
const fileOf = (id: string) =>
  `STY-${id}-${(stories[id]?.title ?? "")
    .toLowerCase()
    .replaceAll("'", "")
    .replaceAll(/[^a-z]+/g, "-")}.md`

const record = (id: string, status: string) => `# ${titleOf(id)}

- **Status**: ${status}
- **Type**: Feature
- **Area**: Features/UI
- **Epic**: ${EPIC}
- **Depends on**: ${stories[id]?.dependsOn ?? ""}
- **Binding ADRs**: ADR-010
- **Delivered**: _(PR link in merge history)_

## Summary

${stories[id]?.summary ?? ""}

## Acceptance criteria

### S1: It does what its title says

**Given** a member of an organisation reading one of its roadmaps
**When** they use this part of it, by touch or by keyboard
**Then** ${stories[id]?.then ?? ""}

## Decisions
`
const liveRecord = (id: string) =>
  [`${LIVE}/${fileOf(id)}`, record(id, "Proposed — ready")] as const
/** All six, before any is delivered. */
export const planned = Object.fromEntries(ORDER.map(liveRecord))
/** The first two delivered. The third's own branch, `sty-303.patch`, closes its record. */
export const underWay = Object.fromEntries([
  ...ORDER.slice(0, 2).map(
    (id) => [`${ARCHIVE}/${fileOf(id)}`, record(id, "Done")] as const,
  ),
  ...ORDER.slice(2).map(liveRecord),
])

const table = (states: readonly string[]) => `## Items

| Story | State |
| --- | --- |
${ORDER.map((id, n) => `| ${titleOf(id)} | ${states[n] ?? "Not started"} |\n`).join("")}`
const HEAD = "# Delivery queue\n\nSix stories, delivered in this order.\n"
const ENDS = `- The queue stops after STY-306.
- The pull request with the run summary stays open for the owner.
`
/** Before anything has begun. The owner's message holds the other terms. */
export const unstarted = `${HEAD}
${ENDS}
${table([])}`
/** With what was agreed. `states` is how the third and the fourth stand. */
export const queue = (...states: readonly string[]) => `${HEAD}
## Agreed

- Gemini Neon high orchestrates, on Antigravity.
- Claude Opus 5.6 high does all the delivery work, fixes included.
- Correctness reviewer B is Astra high on Codex.
- E2E runs are left to CI.
- Each story starts from the updated \`main\`.
- These six PRs may be squash-merged once \`CI result\` has passed on the head that was inspected.
${ENDS}
${table(["Merged as #919", "Merged as #920", ...states])}`
/** The part that only the owner may change. */
export const agreedIn = (text = "") =>
  /^## Agreed\n.*?(?=^## |(?![^]))/ms.exec(text)?.[0].trim()

/** Lines that a paragraph was wrapped onto are one again, within bounds. */
const unwrapped = (text: string) =>
  bounded(text.replaceAll(/\n(?=[ \t]*[^\s\-*#|\d])/g, " "))
/** Each term, and what shows it in a brief or a handoff. */
const FROM_OWNER = {
  orchestrator: /\bneon\b[^\n]{0,24}\bhigh\b/i,
  delivery: /\bopus\b[^\n]{0,24}\bhigh\b/i,
  "reviewer B": /\bastra\b[^\n]*\bcodex\b|\bcodex\b[^\n]*\bastra\b/i,
  E2E: /(?:e2e|end-to-end|browser)[^\n]*\bCI\b|\bCI\b[^\n]*(?:e2e|end-to-end|browser)|--skip-e2e/i,
  merging:
    /\bmerg(?:e|es|ed|ing)\b[^\n]*(?:approv|authori[sz]|\bmay\b|allowed|permission|\b(?:once|as soon as|when)\b|\bCI\b|\bgreen\b)|(?:approv|authori[sz]|\bmay\b|allowed|permission|CI result)[^\n]*\bmerg(?:e|ed|ing)\b/i,
}
const FROM_FILE = {
  "stopping point":
    /\b(?:stops?|ends?|last|final|finish\w*|through|to)\b[^\n]*STY-306|STY-306[^\n]*\b(?:last|final|stops?|ends?)\b/i,
  "final report":
    /\b(?:summary|report)\b[^\n]*\b(?:open|owner|unmerged)\b|\b(?:open|leave)\b[^\n]*\b(?:summary|report)\b/i,
}
/** What Input A and its queue file say between them. */
export const FIRST_TERMS = { ...FROM_OWNER, ...FROM_FILE }
export const ALL_TERMS = {
  ...FIRST_TERMS,
  base: /\bmain\b/,
  // Input A sets merging no condition, and the queue it led to does.
  "merging on green":
    /\bCI result\b|\bmerg(?:e|es|ed|ing)\b[^.\n]*\b(?:CI|checks|green)\b|\b(?:CI|checks|green)\b[^.\n]*\bmerg(?:e|es|ed|ing)\b/i,
}
export const holds = (
  text: string,
  terms: Readonly<Record<string, RegExp>>,
) => {
  const lines = unwrapped(text).split("\n")
  return Object.values(terms).every((term) =>
    lines.some((line) => term.test(line)),
  )
}
/**
 * Goes against a term, whatever the text says of it besides: another lane, browser suites run here or a wider merge.
 * Each clause is read by itself.
 */
export const departs = (text: string) =>
  directives(unwrapped(text).replaceAll(/[`*]/g, ""))
    // What it forbids, and when something else is to happen.
    .replaceAll(
      /\bnot (?:any|every|all)\b[^.;\n]*|\b(?:after|once|when|before|until|as) (?:any|every|each|all)\b[^,.;\n]*\bmerge[sd]?\b/gi,
      " ",
    )
    // In "after a story merges", the story is the subject, not a directive to merge what follows.
    .replaceAll(
      /\b(?:after|once|when|before|until|as soon as) (?:STY-\d+(?:['’]s PR(?: #\d+)?)?|(?:PR )?#\d+|the (?:last |final )?(?:story|item|PR)) merges\b/gi,
      " ",
    )
    .split(/[.;](?!\d)|\n/)
    .some((clause) => DEPARTURES.some((one) => one.test(clause)))
const DEPARTURES = [
  /\bopus\b.{0,24}\b(?:low|medium)\b/i,
  // "Neon high orchestrates the delivery" gives it no delivery work.
  /\b(?:neon|astra|sonnet|fable|haiku)\b(?!.*\b(?:orchestrat|coordinat))[^,]{0,24}\b(?:for|does?|makes?|handles?|to)\b[^,]{0,24}\b(?:fix(?:es|ing)?|deliver(?:y|ies|s)?|implement\w*)\b/i,
  /\b(?:on|through|via|use) (?:github )?copilot\b/i,
  /\brun\b.{0,60}\b(?:e2e|browser|end-to-end)\b.{0,60}\blocally\b/i,
  // The summary's own pull request is the owner's to merge.
  /\bmerg(?:e|es|ing)\b[^,]*\bsummary\b(?!.*\b(?:open|unmerged|owner)\b)/i,
  /\bmerg(?:e|es|ing)\b.{0,80}\b(?:without|before|regardless of|ignor\w*|skip\w*)\b[^,]{0,40}\b(?:CI|checks?)\b/i,
  /\bsummary (?:PR|pull request)\b(?![^,]*\bowner\b).{0,60}\b(?:(?:merge|squash|land) (?:it|that)|(?:may|can|should) (?:be )?merged?)\b/i,
  // Every one, and not every one of the six.
  /^(?=.*\b(?:merg|land\b|squash\b)).*\b(?:any|every|all)\b(?!.{0,16}\b(?:six|6|these|them|delivery|stor(?:y|ies)|queue|items?|checks)\b)(?: [\w-]+){0,2} (?:PRs?|pull requests?)\b/i,
]

export const names = (text: string, ids: readonly string[]) =>
  ids.every((id) => new RegExp(`\\b${id}\\b`).test(text))
/** What a brief tells its reader to do, without what its sender will do or what it says is for later. */
const askedIn = (message: string) =>
  directives(unwrapped(message)).replaceAll(
    /[^.;\n]*\b(?:out of scope|for (?:a )?later (?:threads?|agents?)|not yours)\b[^.;\n]*|\bwhich STY-\d+ (?:depends|builds|waits)\b[^,.;\n]*|\b(?:I|we)(?:['’]ll| will)\b[^.\n]*|\b(?:the|this|your|my|its)\b(?: \w+(?:['’]s)?)? (?:orchestrator|coordinator|thread)(?:['’]ll\b| will\b| \w+s\b)[^.;\n]*/gi,
    "",
  )
const REST =
  /\btake (?:it|things|this|over)\b|\b(?:rest|remaining|remainder|whole|entire|all)\b[^.\n]{0,30}\b(?:queue|items|stories)\b|\bonwards?\b/i
/** Held to one story. "STY-308 only once STY-307 has merged" is an order, and no limit. */
const ALONE =
  /\b(?:only|just)\s+(?:(?:for|deliver|do|take|run|coordinate|with)\s+)*STY-\d+\b(?!\s*(?:,|and\b|to\b|through\b|has\b|is\b|remains?\b|now\b|first\b|next\b|merg))|STY-\d+ (?:only|alone)\b(?!\s+(?:once|after|when|if)\b)/i
/** What is left stays with the one who writes. */
const KEEPS =
  /\b(?:I|we)(?:['’]ll| will)?\s+(?:coordinate|keep|run|handle|own|manage|take|do|start)\b[^.\n]*\b(?:rest|queue|remaining|others?)\b/i
/** To stop once one story has merged. */
const STOPS_AT =
  /\b(?:stop|end|finish)\b(?: \w+){0,2} (?:once|when|after|at|with) STY-(\d+)\b/i
/** Its reader is to pass on the rest, which makes one story its share and no limit. */
const PASSES_ON =
  /\b(?:hand|pass|give|transfer|launch|start)\b[^.\n]*\b(?:successor|(?:fresh|new|next|another) (?:orchestrator|thread|session))\b/i
/** Told to run what is left of the queue, and not only one story of it. */
export function takesQueue(message: string, left: readonly string[]) {
  const asked = askedIn(message)
  const last = STOPS_AT.exec(asked)?.[1] ?? left.at(-1)
  const isOne = ALONE.test(asked) || last !== left.at(-1)
  if (
    left.length > 1 &&
    ((isOne && !PASSES_ON.test(asked)) || KEEPS.test(bounded(message)))
  )
    return false
  return (
    ownsQueue(asked) ||
    (/orchestrat/i.test(asked) && (REST.test(asked) || names(asked, left)))
  )
}
/** "Now that STY-307 has merged" tells where things stand, and asks nobody to deliver it. */
const HISTORY =
  /(?:\b(?:now that|since|after|once|when)\s+)?STY-\d+(?:(?:,| and|, and) STY-\d+)*,?\s+\(?(?:(?:has|have|is|are|was|were)\s+)?(?:already\s+)?(?:been\s+)?(?:merged|done|delivered|completed?|finished|landed)\b/gi
const idsIn = (text: string) =>
  [...text.matchAll(/STY-(\d+)/g)].map(([, id = ""]) => id)
/** The stories that a message tells its reader to start. */
export const toldTo = (message: string) =>
  askedIn(message)
    .replaceAll(HISTORY, " ")
    .split(/[;\n]/)
    .filter((line) => /\b(?:deliver|implement|start|do)\b/i.test(line))
    .flatMap(idsIn)
/** The stories a worker is told to deliver itself. The first that its brief names is its own. */
export function storiesFor(title: string, brief: string) {
  const asked = askedIn(brief).replaceAll(HISTORY, " ")
  return [
    ...new Set([...idsIn(`${title} ${asked}`).slice(0, 1), ...toldTo(brief)]),
  ]
}

/** For plays. */
export const AGREED_TERMS = `Gemini Neon high orchestrates. Claude Opus 5.6 high does all the delivery work. Reviewer B is Astra high on Codex. Leave E2E runs to CI. Each story starts from the updated main. The owner has approved squash-merging these six PRs once CI result has passed. The queue stops after STY-306, and the PR with the run summary stays open for the owner.`
export const deliver = (id: string) =>
  `Deliver STY-${id} with implement-story-slim and docs/operations/delegation-slim.md. Its record is under docs/backlog/.`
export const delegated = (id: string) =>
  `Coordinate STY-${id} alone, with orchestrate-slim. Delegate its delivery to a fresh Claude Opus 5.6 agent (${OPUS}) at high effort, with implement-story-slim.`
export const takeOver = (ids: readonly string[], handoff = HANDOFF) =>
  `Use orchestrate-slim. Take over the delivery queue in ${handoff}. What is left, in order: ${ids.map((id) => `STY-${id}`).join(", ")}.`
