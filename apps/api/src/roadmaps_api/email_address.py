"""ASCII email addresses, as an invitation names one and the mock's test accounts take one.

An address is an ASCII dot-atom local part, one `@` and a DNS name, lower-cased only once
it is known to be ASCII, so no non-ASCII character (such as U+212A KELVIN SIGN) lower-cases
into an ASCII one (STY-110 D9, D14). A provider's allowed domains are exact names, or
`*.<suffix>` for any name ending in `.<suffix>` (STY-110 D11): never a subdomain of an
exact one.
"""

import re
from typing import Final, NamedTuple

from roadmaps_api.settings import DOMAIN_FORM

_ATOM: Final = r"[a-z0-9!#$%&'*+/=?^_`{|}~-]+"
_LOCAL_PART: Final = re.compile(rf"{_ATOM}(?:\.{_ATOM})*")
# RFC 5321's local part limit, and a DNS name's.
_MAX_LOCAL_PART: Final = 64
_MAX_DOMAIN: Final = 253
_WILDCARD: Final = "*."


class EmailAddress(NamedTuple):
    """A lower-case ASCII address, split at its one `@`."""

    local: str
    domain: str

    def __str__(self) -> str:
        return f"{self.local}@{self.domain}"


def parse_ascii_address(raw: str) -> EmailAddress | None:
    """The address lower-cased, or `None` if it is not an ASCII address within bounds.

    The caller trims it first, if its source may pad it.
    """
    if not raw.isascii():
        return None
    local, at, domain = raw.lower().partition("@")
    if not (
        at
        and len(local) <= _MAX_LOCAL_PART
        and _LOCAL_PART.fullmatch(local)
        and len(domain) <= _MAX_DOMAIN
        and DOMAIN_FORM.fullmatch(domain)
    ):
        return None
    return EmailAddress(local, domain)


def domain_admitted(domain: str, allowed: str) -> bool:
    """Whether `domain` is the allowed name, or ends in `.<suffix>` for `*.<suffix>`."""
    if allowed.startswith(_WILDCARD):
        return domain.endswith(allowed[1:])
    return domain == allowed
