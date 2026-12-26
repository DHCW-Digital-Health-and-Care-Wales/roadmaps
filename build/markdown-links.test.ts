/**
 * Every relative link in the repository's Markdown names a file or directory in the
 * checkout, and its `#anchor`, into the same document or another Markdown file, names a
 * heading there as GitHub slugs it. A record moves to `_archive/` when it closes
 * (docs/AGENTS.md), which breaks the links into it and the relative links out of it, and
 * a section that moves to another file breaks the anchors into it.
 * Incident: in November 2026 an epic's archive move left its stories' links to the epic
 * one directory too high, caught only in review, and earlier moves had broken 14 links
 * in two delivery-run records; a README split broke a runbook's link to a section that
 * moved, also caught only in review. Review by February 2027 whether it has caught any
 * since.
 *
 * No link leads to a live story, chore or defect: each delivery that closed one had to
 * edit every document linking it, and so conflicted with the next. The archived records
 * written before that rule keep such links, which may go stale as those records close.
 */
import { readFileSync } from "node:fs"
import { join, posix } from "node:path"

import { describe, expect, it } from "vitest"

import {
  CODE_FENCE_SOURCE,
  checkoutMembership,
  HTML_COMMENT_SOURCE,
  listRepositoryFiles,
  ROOT,
  SKIPPED_PROSE,
} from "./markdown-helpers.ts"

/** A template whose links are placeholders. */
const EXEMPT_PATH = ".github/pull_request_template.md"

/** A live story, chore or defect, which moves to `_archive/` when it closes. */
const LIVE_RECORD =
  /^docs\/backlog\/(?:EPC-[^/]+|chores|defects)\/(?:STY|CHO|DEF)-\d{3}-[^/]+\.md$/
/** Closed records, which are not rewritten. */
const ARCHIVE = "docs/backlog/_archive/"

/** Whether a link is an archived record's to a record that has since closed too. */
function wentStaleInArchive(
  { path, target }: { path: string; target: string },
  inCheckout: (path: string) => boolean,
): boolean {
  return (
    path.startsWith(ARCHIVE) &&
    LIVE_RECORD.test(target) &&
    inCheckout(target.replace("docs/backlog/", ARCHIVE))
  )
}

/** Whether a link will break, or need an edit, when the live record it leads to closes. */
function tiesToLiveRecord({
  path,
  target,
}: {
  path: string
  target: string
}): boolean {
  return (
    LIVE_RECORD.test(target) && target !== path && !path.startsWith(ARCHIVE)
  )
}

/**
 * What a document shows rather than says, so its links are examples, read in the
 * document's order so each ends where it does. An indented code block is still prose
 * here: its indent is a nested list's too.
 */
const NOT_PROSE = new RegExp(
  [
    CODE_FENCE_SOURCE,
    HTML_COMMENT_SOURCE,
    // A code span, closed by as many backticks as open it, within its paragraph.
    /(?<!`)(?<ticks>`+)(?!`)(?:(?!\n[ \t]*\n)[\s\S])*?(?<!`)\k<ticks>(?!`)/
      .source,
  ].join("|"),
  "gm",
)
/**
 * An inline link or image: its destination, in `<>` or bare (which may hold balanced
 * brackets), then an optional title.
 */
const INLINE_LINK =
  /\]\((?:<([^>\n]+)>|((?:[^()\s]|\([^()\s]*\))+))(?:\s+(?:"[^"]*"|'[^']*'))?\)/g
/** A URL with a scheme, or a root-absolute path. */
const NOT_RELATIVE = /^(?:[a-z][a-z+.-]*:|\/)/i

/**
 * A relative link: its file, empty for an anchor into the same document, and its
 * anchor, if it has one. A query drops the anchor: `?plain=1` shows the file's source,
 * whose anchors are its lines.
 */
interface Link {
  file: string
  anchor?: string
}

/** The relative targets of a document's inline links and images, in its prose. */
function relativeLinks(markdown: string): Link[] {
  const prose = markdown.replace(NOT_PROSE, "")
  return [...prose.matchAll(INLINE_LINK)]
    .map(([, bracketed, bare]) => bracketed ?? bare ?? "")
    .filter((target) => !NOT_RELATIVE.test(target))
    .map((target) => {
      const [, path = "", query, anchor] =
        /^([^?#]*)(\?[^#]*)?(?:#(.*))?$/.exec(target) ?? []
      const file = decodeURIComponent(path)
      return query === undefined && anchor
        ? { file, anchor: decodeURIComponent(anchor) }
        : { file }
    })
}

/** Drops inline `<...>` tags from a heading slice by scanning brackets linearly. */
function stripHtmlTags(text: string): string {
  let out = ""
  let cursor = 0
  while (cursor < text.length) {
    const open = text.indexOf("<", cursor)
    if (open === -1) {
      out += text.slice(cursor)
      break
    }
    const close = text.indexOf(">", open + 1)
    if (close === -1) {
      out += text.slice(cursor)
      break
    }
    out += text.slice(cursor, open)
    cursor = close + 1
  }
  return out
}

/**
 * A heading's text as GitHub slugs it: a code span's content kept as written, a link's
 * text in place of the link, and images, emphasis, HTML tags and entities dropped. A
 * backslash keeps the character after it literal.
 */
function headingText(heading: string): string {
  const ESCAPED_UNDERSCORE = "\uE000"
  return heading
    .split(/((?<!`)(`+)(?!`)[\s\S]*?(?<!`)\2(?!`))/)
    .map((part, index) => {
      // split's capture group interleaves the code spans and their backtick runs.
      if (index % 3 === 1) {
        const code = part.replace(/^(`+)([\s\S]*)\1$/, "$2")
        return /^ .*[^ ].* $/.test(code) ? code.slice(1, -1) : code
      }
      if (index % 3 === 2) return ""
      let text = stripHtmlTags(
        part
          .replace(/\\_/g, ESCAPED_UNDERSCORE)
          .replace(/\\([!-/:-@[-`{-~])/g, "$1")
          .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
          .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
          .replace(/<((?:https?|mailto):[^>\s]*)>/g, "$1"),
      ).replace(/&(?:[a-z][a-z\d]*|#\d+|#x[\da-f]+);/gi, "")
      for (let previous = ""; previous !== text;) {
        previous = text
        text = text.replace(
          /(?<![\p{L}\p{N}])(_+)(?=\S)(.+?)(?<=\S)\1(?![\p{L}\p{N}])/gu,
          "$2",
        )
      }
      return text.replaceAll(ESCAPED_UNDERSCORE, "_")
    })
    .join("")
}

/**
 * GitHub's heading slug (github-slugger): lower case, every character but a letter,
 * mark, digit, `_`, `-` or space dropped, each space a hyphen; a slug already taken
 * gains `-1`, `-2` and so on.
 */
function slugger(): (text: string) => string {
  const taken = new Map<string, number>()
  return (text) => {
    const base = text
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, "")
      .replaceAll(" ", "-")
    let slug = base
    while (taken.has(slug)) {
      const count = (taken.get(base) ?? 0) + 1
      taken.set(base, count)
      slug = `${base}-${String(count)}`
    }
    taken.set(slug, 0)
    return slug
  }
}

/** An ATX heading: its text, less any closing run of `#`. */
const ATX_HEADING = /^ {0,3}#{1,6}(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/gm
/** An HTML element's `id` or `name`, an anchor GitHub keeps beside the headings'. */
const HTML_ANCHOR = /<[a-z][^>]*?\s(?:id|name)=(?:"([^"]*)"|'([^']*)')/gi
/** YAML front matter, which GitHub shows as a table, never as headings. */
const FRONT_MATTER = /^---\n[\s\S]*?\n---(?:\n|$)/

/** The anchors a Markdown document defines: its headings' slugs and its HTML anchors. */
function anchorsIn(markdown: string): Set<string> {
  const prose = markdown.replace(FRONT_MATTER, "").replace(SKIPPED_PROSE, "")
  const slug = slugger()
  return new Set([
    ...[...prose.matchAll(ATX_HEADING)].map(([, text = ""]) =>
      slug(headingText(text.trim())),
    ),
    ...[...prose.matchAll(HTML_ANCHOR)].map(
      ([, double, single]) => double ?? single ?? "",
    ),
  ])
}

describe("markdown links", () => {
  it("reads only relative targets, with their anchors, in prose", () => {
    const markdown = [
      "See [the epic](../README.md#progress) and ![a frame](frame.png 'x').",
      'A [titled link](notes.md "Notes"), a [site](https://example.org#top) and [a heading](#top).',
      "A capture: ![the menu](<shots/menu open.png>), [a spaced name](<my%20notes.md#a%20b>).",
      "A [bracketed name](notes_(old).md) and a [plain view](guide.md?plain=1#top).",
      "Code keeps its own: `[a](missing.md)`, ``[b](missing.md) and a ` `` and a span",
      "that `wraps [c](missing.md)",
      "over a line`. <!-- [d](missing.md) -->",
      "```md",
      "[e](missing.md)",
      "```",
      "~~~",
      "[f](missing.md)",
      "~~~",
      "1. A step:",
      "   ````md",
      "   ```md",
      "   [g](missing.md)",
      "   ```",
      "   [h](missing.md)",
      "   ````",
      "   - [a nested item](nested.md)",
      "",
      "Write `<!--` to open a comment, [a link between](between.md), and `-->` to close.",
      "```md",
      "```ts",
      "[i](missing.md), since a fence with a language closes nothing",
      "````",
      "See [the record](record.md) and its `Status`.",
      "A lone ` reaches no further than its paragraph.",
      "",
      "After it, [a link](after.md#) and its `code`.",
      "```md",
      "[j](missing.md), in a fence left open",
    ].join("\n")

    expect(relativeLinks(markdown)).toEqual([
      { file: "../README.md", anchor: "progress" },
      { file: "frame.png" },
      { file: "notes.md" },
      { file: "", anchor: "top" },
      { file: "shots/menu open.png" },
      { file: "my notes.md", anchor: "a b" },
      { file: "notes_(old).md" },
      { file: "guide.md" },
      { file: "nested.md" },
      { file: "between.md" },
      { file: "record.md" },
      { file: "after.md" },
    ])
  })

  // Each slug as GitHub's own rendering (`gh api /markdown`) gave it in December 2026.
  it.each([
    ["Acceptance criteria", "acceptance-criteria"],
    ["Steps 3–6 (delivery)", "steps-36-delivery"],
    ["`build/agent-guides.test.ts` paths", "buildagent-guidestestts-paths"],
    ["__Bold__ and *em* and ~~gone~~", "bold-and-em-and-gone"],
    ["snake_case outside code", "snake_case-outside-code"],
    ["A [linked](../x.md#y) word", "a-linked-word"],
    ["An ![icon](i.png) here", "an--here"],
    ["<kbd>Ctrl</kbd> + K", "ctrl--k"],
    ["Fish &amp; chips", "fish--chips"],
    ["A \\_literal\\_ underscore", "a-_literal_-underscore"],
    ["Café déjà vu", "café-déjà-vu"],
    ["ADR-016: One workspace", "adr-016-one-workspace"],
    ["`` a`b ``", "ab"],
  ])("slugs the heading %j as GitHub does: %s", (heading, slug) => {
    expect(slugger()(headingText(heading))).toBe(slug)
  })

  it("reads a document's anchors: headings, numbered when repeated, and HTML ids", () => {
    const markdown = [
      "---",
      "# not: a heading",
      "---",
      "# Title #",
      "## Notes",
      "### Notes",
      "#### Notes-1",
      "## Notes",
      "#Not a heading",
      "    ## Indented four spaces: a code block, not a heading",
      "```md",
      "## Fenced",
      "```",
      "<!-- ## Commented -->",
      "<a id=\"custom\"></a> and <a name='legacy'></a>",
    ].join("\n")

    expect([...anchorsIn(markdown)]).toEqual([
      "title",
      "notes",
      "notes-1",
      "notes-1-1",
      "notes-2",
      "custom",
      "legacy",
    ])
  })

  it("lets only an archived record keep a link to a record that has closed", () => {
    const closed = "docs/backlog/EPC-001-lists/STY-002-sort.md"
    const inCheckout = checkoutMembership([
      "docs/backlog/_archive/EPC-001-lists/STY-002-sort.md",
    ])
    const archived = "docs/backlog/_archive/defects/DEF-001-flicker.md"

    expect(
      [
        { path: archived, target: closed },
        { path: archived, target: closed.replace("002", "003") },
        { path: "docs/analysis/lists.md", target: closed },
      ].map((link) => wentStaleInArchive(link, inCheckout)),
    ).toEqual([true, false, false])
  })

  it("lets a live record link its own sections, but not another live record", () => {
    const live = "docs/backlog/EPC-001-lists/STY-002-sort.md"

    expect(tiesToLiveRecord({ path: live, target: live })).toBe(false)
    expect(
      tiesToLiveRecord({ path: live, target: live.replace("002", "003") }),
    ).toBe(true)
  })

  const files = listRepositoryFiles()
  const inCheckout = checkoutMembership(files)
  const markdownFiles = files.filter((path) => path.endsWith(".md"))
  const checked = markdownFiles.filter((path) => path !== EXEMPT_PATH)
  const anchorsOf = new Map<string, Set<string>>()
  const anchors = (path: string): Set<string> => {
    let found = anchorsOf.get(path)
    if (!found) {
      found = anchorsIn(readFileSync(join(ROOT, path), "utf8"))
      anchorsOf.set(path, found)
    }
    return found
  }
  const links = checked.flatMap((path) =>
    relativeLinks(readFileSync(join(ROOT, path), "utf8")).map((link) => ({
      path,
      link,
      target: link.file ? posix.join(posix.dirname(path), link.file) : path,
    })),
  )
  const shown = ({ path, link }: (typeof links)[number]): string =>
    `${path} -> ${link.file}${link.anchor === undefined ? "" : `#${link.anchor}`}`

  it("reads the repository's Markdown and its anchored links", () => {
    expect(markdownFiles, "the scan reads the repository's Markdown").toContain(
      "docs/AGENTS.md",
    )
    expect(
      links.filter(({ link }) => link.anchor !== undefined).length,
    ).toBeGreaterThan(0)
  })

  it("resolves every relative link to a file or directory in the checkout", () => {
    const broken = links
      .filter(
        (entry) =>
          !inCheckout(entry.target) && !wentStaleInArchive(entry, inCheckout),
      )
      .map((entry) => shown(entry))

    expect(
      broken,
      "A moved file breaks the relative links into it and out of it: point each at the file's path now. " +
        "A target must be tracked, or untracked and outside .gitignore. Exempt only a template whose links are placeholders.",
    ).toEqual([])
  })

  it("resolves every anchor into Markdown to a heading or HTML anchor there", () => {
    const broken = links
      .filter(
        ({ link, target }) =>
          link.anchor !== undefined &&
          target.endsWith(".md") &&
          inCheckout(target) &&
          !anchors(target).has(link.anchor),
      )
      .map((entry) => shown(entry))

    expect(
      broken,
      "A moved or renamed section breaks the anchors into it: point each at the heading's " +
        "slug now, as GitHub makes it (lower case, punctuation dropped, spaces as hyphens, " +
        "a repeated heading numbered -1, -2).",
    ).toEqual([])
  })

  it("links to no live story, chore or defect", () => {
    const linked = links
      .filter((entry) => tiesToLiveRecord(entry))
      .map((entry) => shown(entry))

    expect(
      linked,
      "Name a live record by its ID without a link: it moves when it closes, and its delivery would then edit this line beside another's (docs/AGENTS.md).",
    ).toEqual([])
  })
})
