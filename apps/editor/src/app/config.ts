import { z } from "zod/mini"

/**
 * An external address is a web page people leave the app for, so only https, and never one
 * with credentials in it.
 */
function isHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return (
      url.protocol === "https:" && url.username === "" && url.password === ""
    )
  } catch {
    return false
  }
}

/** An unset or blank variable means "none". */
const blankToUndefined = z.transform((value: string | undefined) => {
  const trimmed = value?.trim()
  return trimmed === "" ? undefined : trimmed
})

/** Optional: blank means no link; anything else must be an https address. */
const optionalHttpsUrlSchema = z.pipe(
  z.pipe(z.optional(z.string()), blankToUndefined),
  z.optional(
    z
      .string()
      .check(
        z.refine(isHttpsUrl, "must be an https:// address, or left blank"),
      ),
  ),
)

/** An unset or blank variable takes `fallback`; anything else must be one of `values`. */
function choiceSchema<const T extends readonly [string, ...string[]]>(
  values: T,
  fallback: T[number],
) {
  return z.pipe(
    z.pipe(z.optional(z.string()), blankToUndefined),
    z.pipe(
      z.optional(
        z.enum(values, `must be ${values.join(" or ")}, or left blank`),
      ),
      z.transform((value) => value ?? fallback),
    ),
  )
}

/** What either data source needs. */
const commonSchema = z.object({
  /** Where roadmaps come from: Google Sheets (the default) or the API (ADR-020). */
  VITE_DATA_SOURCE: choiceSchema(["sheets", "api"], "sheets"),
  VITE_FEEDBACK_URL: optionalHttpsUrlSchema,
  VITE_REPOSITORY_URL: optionalHttpsUrlSchema,
})

const sheetsSchema = z.pipe(
  z.object({
    VITE_GOOGLE_CLIENT_ID: z
      .string("is required")
      .check(
        z.trim(),
        z.regex(
          /^[\w-]+\.apps\.googleusercontent\.com$/,
          "must be a Google OAuth client ID ending in .apps.googleusercontent.com",
        ),
      ),
    VITE_GOOGLE_SPREADSHEET_ID: z
      .string("is required")
      .check(z.trim(), z.regex(/^[\w-]+$/, "must be a Google spreadsheet ID")),
  }),
  z.transform((env) => ({
    dataSource: "sheets" as const,
    googleClientId: env.VITE_GOOGLE_CLIENT_ID,
    spreadsheetId: env.VITE_GOOGLE_SPREADSHEET_ID,
  })),
)

/** The API needs no address: the editor calls `/api/v1` on its own origin (ADR-020). */
const apiSchema = z.pipe(
  z.object({
    /** Which sign-in the editor starts; the API refuses one it hasn't enabled. */
    VITE_AUTH_PROVIDER: choiceSchema(["google", "local_mock"], "google"),
  }),
  z.transform((env) => ({
    dataSource: "api" as const,
    authProvider: env.VITE_AUTH_PROVIDER,
  })),
)

export type AppConfig = Readonly<
  (z.output<typeof sheetsSchema> | z.output<typeof apiSchema>) & {
    /** Where the phase banner's feedback link goes; none when unset. */
    feedbackUrl?: string | undefined
    /** Where the footer's repository link goes; none when unset. */
    repositoryUrl?: string | undefined
  }
>

/**
 * Validates raw environment variables and returns a frozen config, or throws. Google's
 * variables are read only in Sheets mode, so an API build may keep `.env.production`'s.
 */
export function parseConfig(env: unknown): AppConfig {
  const common = commonSchema.safeParse(env)
  const dataSource = common.success ? common.data.VITE_DATA_SOURCE : undefined
  const specific =
    dataSource === undefined
      ? undefined
      : (dataSource === "api" ? apiSchema : sheetsSchema).safeParse(env)
  if (!common.success || !specific?.success) {
    const issues = [
      ...(common.error?.issues ?? []),
      ...(specific?.error?.issues ?? []),
    ]
    throw new Error(
      `Invalid app configuration (see .env.example):\n${z.prettifyError({ issues })}`,
    )
  }
  return Object.freeze({
    ...specific.data,
    feedbackUrl: common.data.VITE_FEEDBACK_URL,
    repositoryUrl: common.data.VITE_REPOSITORY_URL,
  })
}

export const config: AppConfig = parseConfig(import.meta.env)
