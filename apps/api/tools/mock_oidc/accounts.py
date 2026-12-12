"""Test identities shared by the mock provider's picker and local shortcut."""

import hashlib
from typing import Final

from roadmaps_api.email_address import domain_admitted, parse_ascii_address
from roadmaps_api.identity.providers import LOCAL_MOCK_EMAIL_DOMAINS
from roadmaps_api.models import DISPLAY_NAME_MAX_LENGTH
from tools.seed.personas import LOCAL_MOCK_ISSUER, NAMED_PERSONAS, UNINVITED_PERSONA, PersonaSpec

PERSONAS: Final = (*NAMED_PERSONAS, UNINVITED_PERSONA)
BY_KEY: Final = {persona.key: persona for persona in PERSONAS}
_BY_EMAIL: Final = {persona.email: persona for persona in PERSONAS}


def invited_persona(email: str, display_name: str = "") -> PersonaSpec | None:
    """An existing persona or a stable identity with no grant of access."""
    address = parse_ascii_address(email)
    if address is None or not any(
        domain_admitted(address.domain, allowed) for allowed in LOCAL_MOCK_EMAIL_DOMAINS
    ):
        return None
    email = str(address)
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
