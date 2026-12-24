/**
 * Schema for .data/roadmaps.json. The sync checks it before writing, and a
 * unit test checks the example data, so a parser bug can't ship silently.
 */
import { isDeepStrictEqual } from "node:util"
import { z } from "zod"
import { MAX_OUTLINE_LEVEL } from "../src/lib/outline.ts"
import {
  PLACEMENT_IDS,
  type Placement,
  type Roadmap,
} from "../src/lib/types.ts"

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const MAX_KEY_LENGTH = 64

const localised = z
  .strictObject({ en: z.string(), cy: z.string() })
  .refine(
    (value) => value.en.trim() !== "" || value.cy.trim() === "",
    "Welsh text with no English",
  )

const nonEmpty = localised.refine(
  (value) => value.en.trim() !== "",
  "Empty English text",
)

const isoDate = z.iso.date()

// Each line nests at most one level below the line before it, the first not at all.
const outline = z
  .array(
    z.strictObject({
      text: z.string().refine((text) => text.trim() !== "", "Blank text"),
      level: z.int().min(0).max(MAX_OUTLINE_LEVEL),
    }),
  )
  .refine(
    (lines) =>
      lines.every(
        (line, i) =>
          line.level <= (i === 0 ? 0 : (lines[i - 1]?.level ?? 0) + 1),
      ),
    "A line's level is more than one below the line before it",
  )

const category = z.strictObject({
  key: z.string().max(MAX_KEY_LENGTH).regex(SLUG, "Invalid category key"),
  name: nonEmpty,
  position: z.int().min(1),
})

const organisation = z.strictObject({
  key: z.string().max(MAX_KEY_LENGTH).regex(SLUG, "Invalid organisation key"),
  abbreviation: nonEmpty.optional(),
  shortName: nonEmpty,
  name: nonEmpty,
  national: z.boolean(),
})

const item = z.strictObject({
  title: nonEmpty,
  description: localised,
  outcome: nonEmpty.optional(),
  phase: nonEmpty.optional(),
  tags: z.array(nonEmpty).min(1).optional(),
  details: z.strictObject({ en: outline.min(1), cy: outline }).optional(),
  organisations: z.array(z.string()).min(1).optional(),
})

const items = z.array(item)

/**
 * A value quoted in a message, its control characters escaped: the sync prints the
 * message, so a line break in the data must not start a line of its output (a CI
 * workflow command, say).
 */
const quote = (value: string) => JSON.stringify(value)

/**
 * The keys that stand for more than one category or organisation across the roadmaps:
 * the site shows one of each per key, so every roadmap must name it alike.
 */
function inconsistentKeys(refs: { key: string }[]): string[] {
  const first = new Map<string, { key: string }>()
  const clashes = new Set<string>()
  for (const ref of refs) {
    const earlier = first.get(ref.key)
    if (!earlier) first.set(ref.key, ref)
    else if (!isDeepStrictEqual(earlier, ref)) clashes.add(ref.key)
  }
  return [...clashes]
}

const roadmap = z
  .strictObject({
    slug: z.string().regex(SLUG, "Invalid URL slug"),
    sheetName: z.string().min(1),
    meta: z.strictObject({
      title: nonEmpty,
      category: category.nullable(),
      family: localised,
      statusLabel: localised,
      lastUpdated: z.union([z.literal(""), isoDate]),
      colour: z.string().regex(/^#[0-9a-f]{6}$/i, "Invalid hex colour"),
      vision: localised,
      serviceDescription: localised,
      productLead: z.string(),
    }),
    organisations: z
      .array(organisation)
      .refine(
        (refs) => new Set(refs.map((ref) => ref.key)).size === refs.length,
        "Duplicate organisation keys",
      ),
    items: z.strictObject(
      Object.fromEntries(PLACEMENT_IDS.map((id) => [id, items])) as Record<
        Placement,
        typeof items
      >,
    ),
  })
  .superRefine(({ organisations, items }, context) => {
    const listed = new Set(organisations.map((o) => o.key))
    for (const placement of PLACEMENT_IDS) {
      items[placement].forEach((entry, index) => {
        for (const key of entry.organisations ?? []) {
          if (listed.has(key)) continue
          context.addIssue({
            code: "custom",
            path: ["items", placement, index, "organisations"],
            message: `${quote(key)} is not one of its roadmap's organisations`,
          })
        }
      })
    }
  })

const snapshotSchema = z
  .array(roadmap)
  .min(1)
  .refine(
    (roadmaps) => new Set(roadmaps.map((r) => r.slug)).size === roadmaps.length,
    "Duplicate URL slugs",
  )
  .superRefine((roadmaps, context) => {
    const named = {
      Category: roadmaps.flatMap((r) => r.meta.category ?? []),
      Organisation: roadmaps.flatMap((r) => r.organisations),
    }
    for (const [kind, refs] of Object.entries(named)) {
      for (const key of inconsistentKeys(refs)) {
        context.addIssue({
          code: "custom",
          message: `${kind} key ${quote(key)} is not the same in every roadmap`,
        })
      }
    }
  }) satisfies z.ZodType<Roadmap[]>

/** Throws a readable error if the snapshot doesn't match the schema. */
export function validateSnapshot(data: unknown): Roadmap[] {
  const result = snapshotSchema.safeParse(data)
  if (!result.success) {
    throw new Error(
      `Invalid roadmap snapshot:\n${z.prettifyError(result.error)}`,
    )
  }
  return result.data
}
