# IDA-006: Custom organisation groups on the public site

- **Status**: Spark — deferred from Tenant Admin organisation editing; non-built-in organisations currently group under All Wales or Other NHS Wales bodies
- **Audience**: Tenant Admin + Public reader
- **Area**: Editor + Public site + Multi-tenancy
- **Raised**: 2026-12-18
- **Origin**: Owner grilling on Tenant Admin list management (2026-12-18)
- **Related**: [Tenant Admin](../backlog/personas/tenant-admin.md), [Public reader](../backlog/personas/public-reader.md), `STY-160`, `STY-243`, `STY-246`
- **Promoted to**: none

## Problem

On the public site, the organisation filter neatly groups DHCW's 14 built-in NHS Wales bodies into All Wales, Health Boards, NHS Trusts, Special Health Authorities and Other NHS Wales bodies. Any new organisation a Tenant Admin adds — or any organisation list used by another NHS Wales tenant — falls into either All Wales (if marked national) or Other NHS Wales bodies (unless its abbreviation or name happens to match one of those 14 original NHS Wales entries, in which case it inherits that fixed group even if another organisation meant something different), with no way to put a newly created trust, health board or regional partnership into the right filter group.

## The idea

Let each tenant organise its organisations into meaningful public-site filter groups (starting with NHS Wales's standard groupings, and allowing custom groups as other tenants onboard):

- When adding or editing an organisation, an Admin chooses which group it belongs to (such as Health Boards, NHS Trusts, Special Health Authorities or Local Authorities) rather than relying only on a single National tick box.
- Public readers see clean, logical headings in the organisation filter even as NHS Wales structures evolve.

## Conversation starters

- Is choosing from a fixed set of NHS Wales group types enough for the first year, or will new tenants need fully custom group names?
- Should custom groups replace the "National" tick box, or should "All Wales" stay a special top-level flag?
- How often do NHS Wales organisations change groups in practice — does this wait until a second tenant onboards?
- Before a second organisation publishes its own public site, how should the NHS Wales filter groups be scoped or replaced so another organisation's new body never lands in a mismatched group by accident?
