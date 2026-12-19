# IDA-008: Raise shared-list limits for one organisation without changing others

- **Status**: Spark — revisit once multiple NHS Wales organisations share the service and a larger organisation approaches a default list limit
- **Audience**: Tenant Admin
- **Area**: Multi-tenancy
- **Raised**: 2026-12-19
- **Origin**: Owner grilling on tenant list entry limits (`CHO-082`, 2026-12-19)
- **Related**: [Tenant Admin](../backlog/personas/tenant-admin.md), `CHO-082`, `STY-104`, `EPC-030`
- **Promoted to**: none

## Problem

Every organisation starts with the same default limits on how many product families,
categories, organisations and tags it can hold. While DHCW is the only organisation on
the service, raising a limit globally is easy, but once several NHS Wales organisations of
very different sizes share the platform, raising the limit for everyone just because one
large national body needs more headroom weakens the safeguard for smaller organisations.

## The idea

Allow platform operators to raise or adjust a single running organisation's list limits on
request, audited alongside other operator actions, without redeploying the service or
loosening the defaults for every other organisation.

- An organisation stays on the sensible defaults unless support agrees a higher limit for
  it.
- Support requests triggered when an organisation reaches a limit can be resolved quickly
  for that organisation alone.
- Every limit change is recorded in the platform audit trail with who approved it and why.

## Conversation starters

- Should operators be able to raise each of the four lists independently, or choose from
  a small set of size tiers (for example standard and large national body)?
- Should Tenant Admins see how close their organisation is to any limit once it passes a
  high threshold (for example 80%), or keep limits quiet unless approached?
- What is the upper bound even an operator-granted override should stay within?
