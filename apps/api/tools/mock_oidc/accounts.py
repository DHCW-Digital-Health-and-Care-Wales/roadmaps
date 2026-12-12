"""Test identities shared by the mock provider's picker and local shortcut."""

import hashlib
import re
from typing import Final

from roadmaps_api.identity.providers import LOCAL_MOCK_EMAIL_SUFFIX
from roadmaps_api.models import DISPLAY_NAME_MAX_LENGTH
from roadmaps_api.settings import DOMAIN_FORM
from tools.seed.personas import LOCAL_MOCK_ISSUER, NAMED_PERSONAS, UNINVITED_PERSONA, PersonaSpec

# ASCII dot-atom addresses, within the local part and DNS name limits.
_ATOM: Final = r"[a-z0-9!#$%&'*+/=?^_`{|}~-]+"
_LOCAL_PART = re.compile(rf"{_ATOM}(?:\.{_ATOM})*")
_MAX_LOCAL_PART: Final = 64
_MAX_DOMAIN: Final = 253

PERSONAS: Final = (*NAMED_PERSONAS, UNINVITED_PERSONA)
BY_KEY: Final = {persona.key: persona for persona in PERSONAS}
_BY_EMAIL: Final = {persona.email: persona for persona in PERSONAS}


def invited_persona(email: str, display_name: str = "") -> PersonaSpec | None:
    """An existing persona or a stable identity with no grant of access."""
    if not email.isascii():
        return None
    email = email.lower()
    local, _, domain = email.partition("@")
    if not (
        len(local) <= _MAX_LOCAL_PART
        and _LOCAL_PART.fullmatch(local)
        and len(domain) <= _MAX_DOMAIN
        and domain.endswith(LOCAL_MOCK_EMAIL_SUFFIX)
        and DOMAIN_FORM.fullmatch(domain)
    ):
        return None
    if seeded := _BY_EMAIL.get(email):
        return seeded
    subject = f"local-invited-{hashlib.sha256(email.encode()).hexdigest()}"
    return PersonaSpec(
        key=subject,
        display_name=display_name[:DISPLAY_NAME_MAX_LENGTH].strip() or "Invited member",
        email=email,
        issuer=LOCAL_MOCK_ISSUER,
        subject=subject,
        memberships=(),
    )
