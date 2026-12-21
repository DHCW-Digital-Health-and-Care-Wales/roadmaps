# DHCW logo and icon

**For the Roadmap Editor only.** DHCW gave permission on 10 November 2026 to
use these marks in the editor. Neither the MIT licence nor the Open Government
Licence covers them. See [the branding decision](../../../../../docs/adr/ADR-010-align-the-ui-with-the-dhcw-design-system.md).

The [header](../../components/layout/app-header.tsx) shows the full
[logo](nhsw-logo.svg) on wider screens and the [icon](dhcw-icon-white.svg) on
phones. The [favicon](../../../public/favicon.svg) adds a navy background so
the white icon is visible on light browser tabs.

Both header files are unchanged from the [DHCW design system v0.1.104](https://github.com/DHCW-Digital-Health-and-Care-Wales/dhcw-design-system/tree/bc52697f812699d7701959d8e82f6aa7bcf80fe9/preview/assets).
They also match the assets in npm release 1.8.0. Review replacements separately
from [token upgrades](../../../../../packages/design-tokens/README.md#review-monthly-and-on-each-upgrade)
and check the SVGs for scripts, event handlers and external references.
