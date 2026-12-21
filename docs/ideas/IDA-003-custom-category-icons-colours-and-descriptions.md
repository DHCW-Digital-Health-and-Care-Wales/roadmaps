# IDA-003: Custom category icons, colours and descriptions

- **Status**: Spark — deferred from Tenant Admin category editing; new categories usually use a neutral look on the public site unless their name matches one of DHCW's six original categories
- **Audience**: Tenant Admin + Public reader
- **Area**: Editor + Public site
- **Raised**: 2026-12-18
- **Origin**: Owner grilling on Tenant Admin list management (2026-12-18)
- **Related**: [Tenant Admin](../backlog/personas/tenant-admin.md), [Public reader](../backlog/personas/public-reader.md), `STY-157`, `STY-242`, `STY-245`
- **Promoted to**: none

## Problem

Today only DHCW's six built-in categories have distinctive icons, colours and short descriptions on the public site's landing page. Any new category a Tenant Admin adds — or any category created by another NHS Wales organisation joining the platform — shows a generic neutral icon with no description (unless its name happens to match one of DHCW's six original categories, in which case it unexpectedly inherits DHCW's icon and wording), and renaming a built-in category leaves its old fixed description behind.

## The idea

Let Tenant Admins manage each category's short public description (in English and optional Welsh), pick from an accessible palette of DHCW-compliant colours, and choose an icon from a curated clinical and public-service set.

- Public landing-page tiles stay visually cohesive and accessible without requiring code changes whenever an organisation adds or reshapes a category.
- Other NHS Wales organisations get the same first-class landing page polish as DHCW's six original categories.

## Conversation starters

- Should colours come from a curated accessible palette (guaranteeing contrast against white icons) rather than free-text hex values?
- Should category descriptions be optional so a new category can be created quickly and enriched later?
- How should existing built-in descriptions migrate into tenant data when this ships so DHCW's current landing page stays identical?
- Before a second organisation publishes its own public site, how should DHCW's six original icons and descriptions be scoped or replaced so another organisation's new category never inherits DHCW's wording by accident?
