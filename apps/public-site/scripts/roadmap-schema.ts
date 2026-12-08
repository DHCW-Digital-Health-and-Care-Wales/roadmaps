/**
 * Schema for .data/roadmaps.json. The sync checks it before writing, and a
 * unit test checks the example data, so a parser bug can't ship silently.
 */
import { z } from "zod"
import { MAX_OUTLINE_LEVEL } from "../src/lib/outline.ts"
import { organisationId } from "../src/lib/organisations.ts"
import {
  PLACEMENT_IDS,
  type OrganisationRef,
  type Placement,
  type Roadmap,
} from "../src/lib/types.ts"

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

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
  key: z.string().max(64).regex(SLUG, "Invalid category key"),
  name: nonEmpty,
  position: z.int().min(1),
})

const organisation = z.strictObject({
  code: z
    .string()
    .refine(
      (code) => organisationId(code) !== "",
      "Organisation code with no letters or digits",
    ),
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
 * Names the first two organisation codes that make the same filter id (as
 * `organisationId()` makes it), which the filter could not tell apart.
 */
function sameFilterId(organisations: OrganisationRef[]): string | undefined {
  const codes = new Map<string, string>()
  for (const { code } of organisations) {
    const id = organisationId(code)
    const earlier = codes.get(id)
    if (earlier !== undefined && earlier !== code) {
      return `Organisation codes ${quote(earlier)} and ${quote(code)} make the same filter id`
    }
    codes.set(id, code)
  }
  return undefined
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
    organisations: z.array(organisation),
    items: z.strictObject(
      Object.fromEntries(PLACEMENT_IDS.map((id) => [id, items])) as Record<
        Placement,
        typeof items
      >,
    ),
  })
  .superRefine(({ organisations, items }, context) => {
    const listed = new Set(organisations.map((o) => o.code))
    for (const placement of PLACEMENT_IDS) {
      items[placement].forEach((entry, index) => {
        for (const code of entry.organisations ?? []) {
          if (listed.has(code)) continue
          context.addIssue({
            code: "custom",
            path: ["items", placement, index, "organisations"],
            message: `${quote(code)} is not one of its roadmap's organisations`,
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
    const clash = sameFilterId(roadmaps.flatMap((r) => r.organisations))
    if (clash) context.addIssue({ code: "custom", message: clash })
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
