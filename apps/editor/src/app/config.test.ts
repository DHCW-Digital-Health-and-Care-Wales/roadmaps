import { describe, expect, it } from "vitest"

import { parseConfig } from "@/app/config"

const validEnv = {
  VITE_GOOGLE_CLIENT_ID: "123-abc.apps.googleusercontent.com",
  VITE_GOOGLE_SPREADSHEET_ID: "1wuk_pK1LpfLKmdbg6WsY_qKeBC5lcN4rlsjqkAxtflw",
}

describe("parseConfig, Google Sheets mode (S1)", () => {
  it.each([
    ["unset", {}],
    ["blank", { VITE_DATA_SOURCE: " " }],
    ['"sheets"', { VITE_DATA_SOURCE: "sheets" }],
  ])(
    "maps valid variables to a frozen config when VITE_DATA_SOURCE is %s",
    (_name, dataSource) => {
      const config = parseConfig({
        ...validEnv,
        ...dataSource,
        MODE: "production",
      })

      expect(config).toEqual({
        dataSource: "sheets",
        googleClientId: validEnv.VITE_GOOGLE_CLIENT_ID,
        spreadsheetId: validEnv.VITE_GOOGLE_SPREADSHEET_ID,
      })
      expect(Object.isFrozen(config)).toBe(true)
    },
  )

  it("trims surrounding whitespace", () => {
    const config = parseConfig({
      VITE_GOOGLE_CLIENT_ID: ` ${validEnv.VITE_GOOGLE_CLIENT_ID}\n`,
      VITE_GOOGLE_SPREADSHEET_ID: ` ${validEnv.VITE_GOOGLE_SPREADSHEET_ID} `,
    })

    expect(config).toMatchObject({
      googleClientId: validEnv.VITE_GOOGLE_CLIENT_ID,
      spreadsheetId: validEnv.VITE_GOOGLE_SPREADSHEET_ID,
    })
  })

  it("names every missing variable in the error", () => {
    expect(() => parseConfig({})).toThrow(
      /VITE_GOOGLE_CLIENT_ID[\s\S]*VITE_GOOGLE_SPREADSHEET_ID/,
    )
  })

  it.each([
    ["VITE_GOOGLE_CLIENT_ID", "not-a-client-id"],
    ["VITE_GOOGLE_SPREADSHEET_ID", "has spaces/and slashes"],
    ["VITE_GOOGLE_SPREADSHEET_ID", ""],
  ])("rejects an invalid %s", (key, value) => {
    expect(() => parseConfig({ ...validEnv, [key]: value })).toThrow(
      new RegExp(`Invalid app configuration[\\s\\S]*${key}`),
    )
  })
})

describe("parseConfig, API mode (S1)", () => {
  it("needs nothing else: it asks the API for its sign-in providers (STY-123 D1)", () => {
    const config = parseConfig({
      VITE_DATA_SOURCE: " api ",
      // Gone: a build no longer names its provider.
      VITE_AUTH_PROVIDER: "entra",
    })

    expect(config).toEqual({ dataSource: "api" })
    expect(Object.isFrozen(config)).toBe(true)
  })

  it("ignores Google variables, valid or not (D15)", () => {
    expect(
      parseConfig({
        VITE_DATA_SOURCE: "api",
        VITE_GOOGLE_CLIENT_ID: "not-a-client-id",
        VITE_GOOGLE_SPREADSHEET_ID: validEnv.VITE_GOOGLE_SPREADSHEET_ID,
      }),
    ).toEqual({ dataSource: "api" })
  })
})

describe("parseConfig, data source", () => {
  it.each(["API", "postgres", "sheets,api"])(
    "rejects VITE_DATA_SOURCE=%s",
    (value) => {
      expect(() =>
        parseConfig({ ...validEnv, VITE_DATA_SOURCE: value }),
      ).toThrow(/Invalid app configuration[\s\S]*VITE_DATA_SOURCE/)
    },
  )
})

describe.each([
  ["feedback", "VITE_FEEDBACK_URL", "feedbackUrl"],
  ["repository", "VITE_REPOSITORY_URL", "repositoryUrl"],
] as const)("parseConfig, %s address", (_name, variable, key) => {
  it("is optional: unset or blank means no link", () => {
    expect(parseConfig(validEnv)[key]).toBeUndefined()
    expect(parseConfig({ ...validEnv, [variable]: "  " })[key]).toBeUndefined()
  })

  it("accepts an https address, trimmed, in either mode", () => {
    const address = " https://forms.example.org/roadmaps?src=app "
    for (const env of [validEnv, { VITE_DATA_SOURCE: "api" }]) {
      expect(parseConfig({ ...env, [variable]: address })[key]).toBe(
        "https://forms.example.org/roadmaps?src=app",
      )
    }
  })

  it("rejects an address that is not https, naming its variable", () => {
    expect(() =>
      parseConfig({ ...validEnv, [variable]: "http://example.org/feedback" }),
    ).toThrow(new RegExp(`Invalid app configuration[\\s\\S]*${variable}`))
  })
})

/** Both addresses take the one rule: its cases are held once, on the feedback address. */
describe("parseConfig, an address to link to", () => {
  it.each([
    "http://example.org/feedback",
    "mailto:team@example.org",
    "javascript:alert(1)",
    "//example.org/feedback",
    "example.org/feedback",
    "https://user:secret@example.org/feedback",
    "not a url",
  ])("rejects %s, which is not an https address", (value) => {
    expect(() =>
      parseConfig({ ...validEnv, VITE_FEEDBACK_URL: value }),
    ).toThrow(/Invalid app configuration[\s\S]*VITE_FEEDBACK_URL/)
  })
})
