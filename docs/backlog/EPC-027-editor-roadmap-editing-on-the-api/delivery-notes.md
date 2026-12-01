# EPC-027 delivery notes

What agents delivering or reviewing this epic's stories need, beside
[EPC-024's](../EPC-024-tenancy-sign-in-and-optional-api-mode/delivery-notes.md). See
`docs/AGENTS.md`.

- **A roadmap's id in API mode is its slug, unique only within its tenant** (`STY-117`):
  pending edits, the `removed` set and `cachedRoadmapItems` key a roadmap by id alone, so
  the first story that serves a write from the API keys them by tenant too, or a person
  in two tenants sees one tenant's pending edit on the other's roadmap of the same slug.
  The write hold above the router has no repository in API mode; that story stores the
  hold's tenant and reads through that tenant's repository and keys.
