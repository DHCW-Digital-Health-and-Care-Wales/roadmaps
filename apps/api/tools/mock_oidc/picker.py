"""Self-contained HTML/CSS persona picker for the local and hosted `dev` mock OIDC provider.

Renders zero JavaScript and loads no external assets. Light and dark colours are copied from
the editor's DHCW palette (`apps/editor/src/styles/globals.css`) so the dev/test sign-in screen
feels familiar without coupling `apps/api` to the frontend build. Hosted `dev` pins the exact
inline stylesheet with a SHA-256 Content Security Policy source (`PICKER_STYLE_SRC`).
"""

import base64
import hashlib
import html
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Final

from roadmaps_api.authz import ShippedRoleKey
from roadmaps_api.models import DISPLAY_NAME_MAX_LENGTH, EMAIL_MAX_LENGTH
from tools.mock_oidc.accounts import PERSONAS
from tools.seed.personas import TENANT_SPECS, PersonaSpec, TenantSpec

CANCEL_PERSONA_KEY: Final = "__cancel__"

# Copied from the editor's DHCW light/dark palette (`apps/editor/src/styles/globals.css`)
# so the picker stays a single zero-dependency HTML response.
_PICKER_CSS: Final = """
*, *::before, *::after { box-sizing: border-box; }
:root {
  color-scheme: light dark;
  --bg: #f0f4f5;
  --surface: #ffffff;
  --surface-edge: #f0f4f5;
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
    --surface-edge: #0e1b2f;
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
.action-btn:focus-visible,
.invited-summary:focus-visible,
input:focus-visible {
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
.invited-disclosure {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 6px;
  box-shadow: var(--shadow);
}
.invited-summary {
  list-style: none;
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 2px 10px;
  padding: 11px 14px;
  border-radius: 5px;
  cursor: pointer;
  user-select: none;
  color: var(--ink);
}
.invited-summary::-webkit-details-marker {
  display: none;
}
.invited-summary:hover {
  background: var(--surface-hover);
}
.invited-disclosure:has(> .invited-summary:hover) {
  border-color: var(--border-hover);
}
.invited-disclosure[open] > .invited-summary {
  border-bottom: 1px solid var(--border);
  border-radius: 5px 5px 0 0;
}
.invited-title {
  margin: 0;
  font-size: 0.9375rem;
  font-weight: 700;
  color: var(--ink);
}
.invited-meta {
  font-size: 0.8125rem;
  color: var(--muted);
}
.invited-summary::after {
  content: "";
  width: 8px;
  height: 8px;
  margin-right: 2px;
  border-right: 2px solid var(--muted);
  border-bottom: 2px solid var(--muted);
  transform: translateY(-2px) rotate(45deg);
  transition: transform 0.15s ease;
}
@media (max-width: 520px) {
  .invited-summary {
    grid-template-columns: 1fr auto;
  }
  .invited-meta {
    grid-column: 1;
  }
  .invited-summary::after {
    grid-column: 2;
    grid-row: 1 / span 2;
  }
}
.invited-disclosure[open] > .invited-summary::after {
  transform: translateY(2px) rotate(-135deg);
}
@media (prefers-reduced-motion: reduce) {
  .invited-summary::after {
    transition: none;
  }
}
.invited {
  display: grid;
  gap: 10px;
  padding: 14px;
}
.invited label {
  display: block;
  font-size: 0.9375rem;
  font-weight: 600;
}
.invited input {
  display: block;
  width: 100%;
  margin-top: 4px;
  font: inherit;
  font-weight: 400;
  padding: 8px;
  color: var(--ink);
  background: var(--bg);
  border: 1px solid var(--muted);
  border-radius: 4px;
}
.invited p {
  margin: 0;
  font-size: 0.875rem;
  color: var(--muted);
}
.invited p[role="alert"] {
  padding: 8px 10px;
  border-radius: 4px;
  background: var(--danger-bg);
  color: var(--danger-ink);
  font-weight: 600;
}
.invited button {
  justify-self: start;
}
.picker-footer {
  margin-top: 24px;
  padding-top: 16px;
  border-top: 1px solid var(--border);
  display: flex;
  justify-content: flex-end;
}
.action-btn {
  appearance: none;
  background: var(--surface);
  color: var(--ink);
  border: 1px solid var(--muted);
  border-radius: 4px;
  padding: 9px 16px;
  font: inherit;
  font-weight: 600;
  font-size: 0.875rem;
  line-height: 1.25;
  cursor: pointer;
}
.action-btn:hover {
  background: var(--surface-hover);
  border-color: var(--border-hover);
}
""".strip()

_PICKER_STYLE_SHA256: Final[str] = base64.b64encode(
    hashlib.sha256(_PICKER_CSS.encode("utf-8")).digest()
).decode("ascii")

PICKER_STYLE_SRC: Final[str] = f"'sha256-{_PICKER_STYLE_SHA256}'"


@dataclass(frozen=True)
class PersonaGroup:
    """One tenant (or multi-tenant / zero-tenant) section of the persona picker."""

    heading: str
    slug: str | None
    personas: tuple[PersonaSpec, ...]


def _is_edge_case(persona: PersonaSpec) -> bool:
    return (
        persona.disabled
        or not persona.memberships
        or all(slug in persona.ended_in_tenants for slug, _ in persona.memberships)
    )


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
    if single_tenant and persona.ended_in_tenants:
        badges.append(("ended", "badge badge-warn"))
    if not persona.memberships:
        badges.append(("uninvited", "badge badge-warn"))
    else:
        for slug, role in persona.memberships:
            ended = not single_tenant and slug in persona.ended_in_tenants
            label = (
                role.value
                if single_tenant
                else f"{slug}: {role.value} (ended)"
                if ended
                else f"{slug}: {role.value}"
            )
            css_class = (
                "badge badge-warn"
                if ended
                else "badge badge-admin"
                if role is ShippedRoleKey.ADMIN
                else "badge"
            )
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
    invalid_email: str | None = None,
    display_name: str = "",
) -> str:
    """Renders the self-contained HTML persona picker page."""
    hidden = "\n".join(
        f'<input type="hidden" name="{html.escape(k)}" value="{html.escape(v)}" />'
        for k, v in params.items()
    )
    action = html.escape(form_action)
    hint = (
        '<p role="alert" id="email-hint">Enter a test address such as alex@team.example.</p>'
        if invalid_email is not None
        else '<p id="email-hint">Use a made-up name and an address such as alex@team.example.</p>'
    )
    sections: list[str] = []
    for index, group in enumerate(group_personas(TENANT_SPECS, PERSONAS)):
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
    invited_open = " open" if invalid_email is not None else ""
    return (
        "<!doctype html>"
        '<html lang="en"><head>'
        '<meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        "<title>Local Mock OIDC</title>"
        f"<style>{_PICKER_CSS}</style>"
        "</head><body>"
        '<header class="topbar"><div class="topbar-inner">'
        '<span class="env-tag">Dev / Test Only</span>'
        "<h1>Local Mock OIDC</h1>"
        '<p class="subtitle">Choose a test user, or enter an invited test account.</p>'
        "</div></header>"
        "<main>"
        '<section class="group" aria-labelledby="invited">'
        f'<details class="invited-disclosure"{invited_open}>'
        '<summary class="invited-summary">'
        '<h2 class="invited-title" id="invited">Invited test account</h2> '
        '<span class="invited-meta">Sign in with a *.example address</span>'
        "</summary>"
        f'<form class="invited" method="post" action="{action}" autocomplete="off">'
        f"{hidden}{hint}"
        '<label>Email address<input type="email" name="email" required '
        f'maxlength="{EMAIL_MAX_LENGTH}" aria-describedby="email-hint" '
        f'value="{html.escape(invalid_email or "")}"></label>'
        '<label>Display name (optional)<input name="display_name" '
        f'maxlength="{DISPLAY_NAME_MAX_LENGTH}" value="{html.escape(display_name)}"></label>'
        '<button type="submit" class="action-btn">Sign in</button>'
        "</form></details></section>"
        f'<form method="post" action="{action}">'
        f"{hidden}"
        f"{sections_html}"
        '<footer class="picker-footer">'
        f'<button type="submit" name="persona" value="{CANCEL_PERSONA_KEY}" class="action-btn">'
        "Cancel sign-in</button>"
        "</footer>"
        "</form>"
        "</main>"
        "</body></html>"
    )
