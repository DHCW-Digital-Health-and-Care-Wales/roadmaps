/** What a family write did, naming the family in English, or that it had gone. */
export type FamilyNotice =
  | { kind: "added" | "changed" | "changedPublic"; name: string }
  | { kind: "gone" }
