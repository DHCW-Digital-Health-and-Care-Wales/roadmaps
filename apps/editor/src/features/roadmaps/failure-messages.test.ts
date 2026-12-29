import { describe, expect, it } from "vitest"

import { createI18n } from "@/i18n/create-i18n"
import { supportedLanguages } from "@/i18n/languages"
import type { AppErrorKind } from "@/lib/errors"
import { NAMES_THE_SPREADSHEET } from "@/test/names-the-spreadsheet"

import {
  loadFailureMessage,
  writeFailureMessage,
  type LoadSubject,
  type WriteSubject,
} from "./failure-messages"

const KINDS = Object.keys({
  unauthenticated: true,
  forbidden: true,
  protected: true,
  "not-found": true,
  "rate-limited": true,
  network: true,
  "invalid-response": true,
  "invalid-data": true,
  "not-implemented": true,
  unknown: true,
} satisfies Record<AppErrorKind, true>) as AppErrorKind[]

const WRITE_SUBJECTS = Object.keys({
  lists: true,
  publish: true,
  families: true,
  categories: true,
  organisations: true,
  add: true,
  leads: true,
} satisfies Record<WriteSubject, true>) as WriteSubject[]

const LOAD_SUBJECTS = Object.keys({
  roadmaps: true,
  items: true,
  snapshot: true,
  snapshotHistory: true,
  snapshotHistoryMore: true,
  itemHistory: true,
  families: true,
  members: true,
  assignments: true,
  assignedRoadmaps: true,
} satisfies Record<LoadSubject, true>) as LoadSubject[]

describe("failure messages", () => {
  const { t } = createI18n()

  it("share one write message for a kind, naming what is changed where it differs", () => {
    expect(writeFailureMessage(t, "sheets", "lists", "network")).toBe(
      writeFailureMessage(t, "sheets", "families", "network"),
    )
    expect(writeFailureMessage(t, "sheets", "lists", "forbidden")).toContain(
      "change roadmaps",
    )
    expect(writeFailureMessage(t, "sheets", "publish", "forbidden")).toContain(
      "change this roadmap",
    )
    expect(writeFailureMessage(t, "sheets", "add", "forbidden")).toContain(
      "add roadmaps",
    )
  })

  it.each(["sheets", "api"] as const)(
    "keep the wording a surface words differently (%s)",
    (source) => {
      expect(writeFailureMessage(t, source, "publish", "not-found")).toBe(
        "This roadmap is no longer listed.",
      )
      expect(writeFailureMessage(t, source, "add", "unauthenticated")).toBe(
        "Your session expired before it could be added. Try again.",
      )
    },
  )

  it("say a protected part of the spreadsheet stopped a write, whatever it changes, and who can lift it (STY-051 S7)", () => {
    const message =
      "Part of the spreadsheet is protected, so nothing was changed. Ask its owner to let this account edit it."

    expect(writeFailureMessage(t, "sheets", "publish", "protected")).toBe(
      message,
    )
    expect(writeFailureMessage(t, "sheets", "families", "protected")).toBe(
      message,
    )
    expect(
      writeFailureMessage(
        createI18n({ language: "cy" }).t,
        "sheets",
        "publish",
        "protected",
      ),
    ).toBe(
      "Mae rhan o'r daenlen wedi'i diogelu, felly newidiwyd dim byd. Gofynnwch i'w pherchennog adael i'r cyfrif hwn ei golygu.",
    )
  })

  it("speak Welsh", () => {
    const cy = createI18n({ language: "cy" })
    expect(
      writeFailureMessage(cy.t, "sheets", "families", "forbidden"),
    ).toContain("newid teuluoedd")
    expect(writeFailureMessage(cy.t, "api", "families", "forbidden")).toContain(
      "newid teuluoedd",
    )
  })

  it.each<[AppErrorKind, string]>([
    [
      "invalid-data",
      "The template for new roadmaps is missing or isn't in the expected format in the spreadsheet. Ask the spreadsheet owner to check it.",
    ],
    [
      "network",
      "Couldn't connect. Check your internet connection and try again.",
    ],
    [
      "rate-limited",
      "Too many requests right now. Wait a moment and try again.",
    ],
  ])(
    "say why a roadmap couldn't be added in Google Sheets mode, %s (STY-041 S7)",
    (kind, message) => {
      expect(writeFailureMessage(t, "sheets", "add", kind)).toBe(message)
    },
  )

  it("send Google Sheets mode to the spreadsheet's owner, as before (DEF-046 S1)", () => {
    expect(writeFailureMessage(t, "sheets", "add", "forbidden")).toBe(
      "This Google account isn't allowed to add roadmaps. Ask the spreadsheet owner for edit access.",
    )
    expect(loadFailureMessage(t, "sheets", "roadmaps", "forbidden")).toBe(
      "You don't have access to this spreadsheet. Ask the spreadsheet owner for access.",
    )
    expect(loadFailureMessage(t, "sheets", "items", "invalid-data")).toBe(
      "This roadmap's items aren't in the expected format in the spreadsheet. Ask the spreadsheet owner to check them.",
    )
    expect(loadFailureMessage(t, "sheets", "roadmaps", "invalid-data")).toBe(
      "The list of roadmaps in the spreadsheet isn't in the expected format. Ask the spreadsheet owner to check it.",
    )
  })

  it("say the member list came back in an unexpected format, not the roadmap data (STY-178)", () => {
    expect(loadFailureMessage(t, "api", "members", "invalid-response")).toBe(
      "The member list was in an unexpected format.",
    )
    expect(loadFailureMessage(t, "api", "roadmaps", "invalid-response")).toBe(
      "The roadmap data was in an unexpected format.",
    )
  })

  it("explains lost editing access in Welsh only for an API roadmap write (STY-181)", () => {
    const { t: welsh } = createI18n({ language: "cy" })
    expect(writeFailureMessage(welsh, "api", "publish", "forbidden")).toBe(
      "Allwch chi ddim newid y map trywydd hwn bellach. Gofynnwch i arweinydd penodedig neu weinyddwr am fynediad.",
    )
    expect(writeFailureMessage(t, "api", "lists", "forbidden")).toBe(
      "Your role doesn't let you change roadmaps. Ask an admin for access.",
    )
  })

  it("send API mode to an admin, naming the role's permission (DEF-046 S1)", () => {
    expect(writeFailureMessage(t, "api", "add", "forbidden")).toBe(
      "Your role doesn't let you add roadmaps. Ask an admin for access.",
    )
    expect(loadFailureMessage(t, "api", "roadmaps", "forbidden")).toBe(
      "You don't have access to this organisation's roadmaps. Ask an admin for access.",
    )
    expect(loadFailureMessage(t, "api", "items", "not-found")).toBe(
      "What you're looking for may have been removed, or your access may have ended. Ask an admin to check.",
    )
  })

  describe.each(supportedLanguages)(
    "in API mode, in %s (DEF-046 S2)",
    (language) => {
      const { t: tIn } = createI18n({ language })

      it.each(WRITE_SUBJECTS)(
        "name neither Google nor a spreadsheet when a write to %s fails, whatever the kind",
        (subject) => {
          for (const kind of KINDS) {
            expect(
              writeFailureMessage(tIn, "api", subject, kind),
              kind,
            ).not.toMatch(NAMES_THE_SPREADSHEET)
          }
        },
      )

      it.each(LOAD_SUBJECTS)(
        "name neither Google nor a spreadsheet when the %s can't be read, whatever the kind",
        (subject) => {
          for (const kind of KINDS) {
            expect(
              loadFailureMessage(tIn, "api", subject, kind),
              kind,
            ).not.toMatch(NAMES_THE_SPREADSHEET)
          }
        },
      )
    },
  )

  it.each(supportedLanguages)(
    "keep naming the spreadsheet in Google Sheets mode where its owner can act, in %s (DEF-046 S2)",
    (language) => {
      const { t: tIn } = createI18n({ language })
      for (const kind of ["forbidden", "not-found", "invalid-data"] as const) {
        expect(loadFailureMessage(tIn, "sheets", "roadmaps", kind)).toMatch(
          NAMES_THE_SPREADSHEET,
        )
        expect(writeFailureMessage(tIn, "sheets", "families", kind)).toMatch(
          NAMES_THE_SPREADSHEET,
        )
      }
    },
  )
})
