"""Self-contained HTML/CSS persona picker for the local and hosted `dev` mock OIDC provider.

Renders zero JavaScript and loads no external assets. Light and dark colours are copied from
the editor's DHCW palette (`apps/editor/src/styles/globals.css`) so the dev/test sign-in screen
feels familiar without coupling `apps/api` to the frontend build. Hosted `dev` pins the exact
inline stylesheet with a SHA-256 Content Security Policy hash (`HOSTED_PICKER_CSP`).
"""

import base64
import hashlib
import html
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Final

from roadmaps_api.authz import ShippedRoleKey
from tools.seed.personas import (
    NAMED_PERSONAS,
    TENANT_SPECS,
    UNINVITED_PERSONA,
    PersonaSpec,
    TenantSpec,
)

# Copied from the editor's DHCW light/dark palette (`apps/editor/src/styles/globals.css`)
# so the picker stays a single zero-dependency HTML response.
PICKER_CSS: Final = """
*, *::before, *::after { box-sizing: border-box; }
:root {
  color-scheme: light dark;
  --bg: #f0f4f5;
  --surface: #ffffff;
  --surface-edge: #f7f9fa;
  --surface-hover: #f0f4f5;
  --header: #1b365d;
  --header-ink: #ffffff;
  --header-accent: #005aa8;
  --ink: #212b32;
  --muted: #4c6272;
  --border: #d8dde0;
  --border-edge: #afb8bf;
  --border-hover: #005aa8;
  --focus: #ffeb3b;
  --focus-ink: #212b32;
  --badge-bg: #dbe0e3;
  --badge-ink: #354550;
  --admin-bg: #ccdff1;
  --admin-ink: #004281;
  --warn-bg: #fff59d;
  --warn-ink: #4d4712;
  --danger-bg: #f7d4d1;
  --danger-ink: #6b140e;
  --slug-bg: #dbe0e3;
  --slug-ink: #354550;
  --shadow: 0 1px 2px rgba(33, 43, 50, 0.06);
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #0e1b2f;
    --surface: #13233c;
    --surface-edge: #101f35;
    --surface-hover: #1b365d;
    --header: #1b365d;
    --header-ink: #ffffff;
    --header-accent: #8ab8e6;
    --ink: #f0f4f5;
    --muted: #afb8bf;
    --border: #4c6272;
    --border-edge: #4c6272;
    --border-hover: #8ab8e6;
    --badge-bg: #354550;
    --badge-ink: #dbe0e3;
    --admin-bg: #004281;
    --admin-ink: #ccdff1;
    --warn-bg: #4d4712;
    --warn-ink: #fff59d;
    --danger-bg: #6b140e;
    --danger-ink: #f7d4d1;
    --slug-bg: #1b365d;
    --slug-ink: #dbe0e3;
    --shadow: 0 2px 6px rgba(0, 0, 0, 0.35);
  }
}
html, body {
  margin: 0;
  padding: 0;
  background: var(--bg);
  color: var(--ink);
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
  font-size: 16px;
  line-height: 1.5;
  -webkit-text-size-adjust: 100%;
}
.topbar {
  background: var(--header);
  color: var(--header-ink);
  border-bottom: 3px solid var(--header-accent);
  padding: 16px;
}
.topbar-inner {
  max-width: 640px;
  margin: 0 auto;
}
.env-tag {
  display: inline-block;
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  padding: 2px 8px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.16);
  color: var(--header-ink);
  margin-bottom: 8px;
}
h1 {
  margin: 0 0 4px;
  font-size: 1.5rem;
  font-weight: 700;
  line-height: 1.25;
}
.subtitle {
  margin: 0;
  font-size: 0.9375rem;
  opacity: 0.9;
}
main {
  max-width: 640px;
  margin: 0 auto;
  padding: 20px 16px 32px;
}
.group {
  margin-bottom: 22px;
}
.group-header {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 8px;
  margin: 0 0 8px 2px;
}
.group-label {
  margin: 0;
  font-size: 0.8125rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--muted);
}
.group-slug {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.75rem;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--slug-bg);
  color: var(--slug-ink);
}
.persona-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.persona-btn {
  width: 100%;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 14px;
  padding: 12px 14px;
  text-align: left;
  background: var(--surface);
  color: var(--ink);
  border: 1px solid var(--border);
  border-radius: 6px;
  box-shadow: var(--shadow);
  cursor: pointer;
  font: inherit;
}
.persona-btn.is-edge {
  background: var(--surface-edge);
  border-style: dashed;
  border-color: var(--border-edge);
  box-shadow: none;
}
.persona-btn:hover {
  background: var(--surface-hover);
  border-color: var(--border-hover);
  border-style: solid;
}
.persona-btn:focus-visible,
.cancel-btn:focus-visible {
  outline: 3px solid var(--focus);
  outline-offset: 2px;
  box-shadow: 0 0 0 1px var(--focus-ink);
}
.persona-identity {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.persona-name {
  font-size: 1rem;
  font-weight: 700;
  color: var(--ink);
}
.persona-email {
  font-size: 0.875rem;
  color: var(--muted);
  overflow-wrap: anywhere;
}
.badges {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 4px;
  font-size: 0.75rem;
  font-weight: 700;
  line-height: 1.4;
  background: var(--badge-bg);
  color: var(--badge-ink);
  white-space: nowrap;
}
.badge-admin {
  background: var(--admin-bg);
  color: var(--admin-ink);
}
.badge-warn {
  background: var(--warn-bg);
  color: var(--warn-ink);
}
.badge-danger {
  background: var(--danger-bg);
  color: var(--danger-ink);
}
@media (max-width: 520px) {
  .persona-btn {
    flex-direction: column;
    align-items: flex-start;
  }
}
.picker-footer {
  margin-top: 24px;
  padding-top: 16px;
  border-top: 1px solid var(--border);
  display: flex;
  justify-content: flex-end;
}
.cancel-btn {
  appearance: none;
  background: var(--surface);
  color: var(--ink);
  border: 1px solid var(--muted);
  border-radius: 4px;
  padding: 9px 16px;
  font: 600 0.875rem/1.25 inherit;
  cursor: pointer;
}
.cancel-btn:hover {
  background: var(--surface-hover);
  border-color: var(--border-hover);
}
""".strip()

PICKER_STYLE_SHA256: Final[str] = base64.b64encode(
    hashlib.sha256(PICKER_CSS.encode("utf-8")).digest()
).decode("ascii")

HOSTED_PICKER_CSP: Final[str] = (
    f"default-src 'none'; style-src 'sha256-{PICKER_STYLE_SHA256}'; "
    "form-action 'self'; frame-ancestors 'none'"
)


@dataclass(frozen=True)
class PersonaGroup:
    """One tenant (or multi-tenant / zero-tenant) section of the persona picker."""

    heading: str
    slug: str | None
    personas: tuple[PersonaSpec, ...]


def _is_edge_case(persona: PersonaSpec) -> bool:
    return persona.disabled or bool(persona.ended_in_tenants) or not persona.memberships


def group_personas(
    tenants: Sequence[TenantSpec],
    personas: Sequence[PersonaSpec],
) -> list[PersonaGroup]:
    """Groups personas by tenant, placing each tenant's edge cases at the end of its list."""
    tenant_names = {tenant.slug: tenant.name_en for tenant in tenants}
    by_tenant: dict[str, list[PersonaSpec]] = {tenant.slug: [] for tenant in tenants}
    multi_tenant: list[PersonaSpec] = []
    no_tenant: list[PersonaSpec] = []

    for persona in personas:
        if not persona.memberships:
            no_tenant.append(persona)
        elif len(persona.memberships) == 1:
            slug = persona.memberships[0][0]
            by_tenant.setdefault(slug, []).append(persona)
        else:
            multi_tenant.append(persona)

    groups: list[PersonaGroup] = [
        PersonaGroup(
            heading=tenant_names.get(slug, slug),
            slug=slug,
            personas=tuple(sorted(members, key=_is_edge_case)),
        )
        for slug, members in by_tenant.items()
        if members
    ]
    if multi_tenant:
        groups.append(
            PersonaGroup(
                heading="Multiple tenants",
                slug=None,
                personas=tuple(sorted(multi_tenant, key=_is_edge_case)),
            )
        )
    if no_tenant:
        groups.append(
            PersonaGroup(
                heading="No tenant",
                slug=None,
                personas=tuple(sorted(no_tenant, key=_is_edge_case)),
            )
        )
    return groups


def _persona_badges(persona: PersonaSpec, *, single_tenant: bool) -> list[tuple[str, str]]:
    badges: list[tuple[str, str]] = []
    if persona.disabled:
        badges.append(("disabled", "badge badge-danger"))
    if persona.ended_in_tenants:
        badges.append(("ended", "badge badge-warn"))
    if not persona.memberships:
        badges.append(("uninvited", "badge badge-warn"))
    else:
        for slug, role in persona.memberships:
            label = role.value if single_tenant else f"{slug}: {role.value}"
            css_class = "badge badge-admin" if role is ShippedRoleKey.ADMIN else "badge"
            badges.append((label, css_class))
    return badges


def _render_persona_button(persona: PersonaSpec, *, single_tenant: bool) -> str:
    badges_html = "".join(
        f'<span class="{css_class}">{html.escape(label)}</span>'
        for label, css_class in _persona_badges(persona, single_tenant=single_tenant)
    )
    btn_class = "persona-btn is-edge" if _is_edge_case(persona) else "persona-btn"
    return (
        f'<li><button type="submit" name="persona" value="{html.escape(persona.key)}" '
        f'class="{btn_class}">'
        '<span class="persona-identity">'
        f'<span class="persona-name">{html.escape(persona.display_name)}</span> '
        f'<span class="persona-email">{html.escape(persona.email)}</span>'
        "</span>"
        f'<span class="badges">{badges_html}</span>'
        "</button></li>"
    )


def render_picker_html(
    params: Mapping[str, str],
    *,
    form_action: str,
    tenants: Sequence[TenantSpec] = TENANT_SPECS,
    personas: Sequence[PersonaSpec] = (*NAMED_PERSONAS, UNINVITED_PERSONA),
) -> str:
    """Renders the self-contained HTML persona picker page."""
    hidden = "\n".join(
        f'<input type="hidden" name="{html.escape(k)}" value="{html.escape(v)}" />'
        for k, v in params.items()
    )
    sections: list[str] = []
    for index, group in enumerate(group_personas(tenants, personas)):
        heading_id = f"group-{index}"
        slug_html = (
            f'<span class="group-slug">{html.escape(group.slug)}</span>'
            if group.slug is not None
            else ""
        )
        rows = "\n".join(
            _render_persona_button(persona, single_tenant=group.slug is not None)
            for persona in group.personas
        )
        sections.append(
            f'<section class="group" aria-labelledby="{heading_id}">'
            '<div class="group-header">'
            f'<h2 class="group-label" id="{heading_id}">{html.escape(group.heading)}</h2>'
            f"{slug_html}"
            "</div>"
            f'<ul class="persona-list">{rows}</ul>'
            "</section>"
        )
    sections_html = "\n".join(sections)
    return (
        "<!doctype html>"
        '<html lang="en"><head>'
        '<meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        "<title>Local Mock OIDC</title>"
        f"<style>{PICKER_CSS}</style>"
        "</head><body>"
        '<header class="topbar"><div class="topbar-inner">'
        '<span class="env-tag">Dev / Test Only</span>'
        "<h1>Local Mock OIDC</h1>"
        '<p class="subtitle">Choose a seeded persona to sign in.</p>'
        "</div></header>"
        "<main>"
        f'<form method="post" action="{html.escape(form_action)}">'
        f"{hidden}"
        f"{sections_html}"
        '<footer class="picker-footer">'
        '<button type="submit" name="persona" value="__cancel__" class="cancel-btn">'
        "Cancel sign-in</button>"
        "</footer>"
        "</form>"
        "</main>"
        "</body></html>"
    )
