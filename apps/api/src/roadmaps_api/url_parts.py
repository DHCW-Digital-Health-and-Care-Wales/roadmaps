"""Checks on a URL's parts, for a database's URL, an origin and an issuer alike."""

import ipaddress
from typing import Final

_ASCII_SPACE: Final = 0x20


def is_loopback_host(hostname: str) -> bool:
    """Whether `hostname` is `localhost`, `*.localhost` or a loopback IP (never unspecified)."""
    lowered = hostname.strip("[]").rstrip(".").lower()
    if lowered == "localhost" or lowered.endswith(".localhost"):
        return True
    try:
        ip = ipaddress.ip_address(lowered)
    except ValueError:
        return False
    return ip.is_loopback


def is_loopback_ip(host: str) -> bool:
    """Whether `host` is a literal loopback IP (bracketed or not), never a name."""
    ip = literal_ip(host.strip("[]"))
    return ip is not None and ip.is_loopback


def literal_ip(host: str) -> ipaddress.IPv4Address | ipaddress.IPv6Address | None:
    """The literal IP `host` is, `None` for a name or an IP with a scope ID.

    Python takes any text as a scope ID, so `::1%lo,192.0.2.1` would be one address here
    and two hosts to libpq.
    """
    try:
        return None if "%" in host else ipaddress.ip_address(host)
    except ValueError:
        return None


def has_space_or_control(raw: str) -> bool:
    """Whether `raw` contains any whitespace or ASCII control character."""
    return any(ch.isspace() or ord(ch) < _ASCII_SPACE for ch in raw)
