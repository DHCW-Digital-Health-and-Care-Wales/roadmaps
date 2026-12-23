"""The rules a platform command's arguments share, and how it refuses them by name."""

from collections.abc import Collection, Mapping
from uuid import UUID

from roadmaps_api.email_address import EmailAddress, domain_admitted
from roadmaps_api.identity.providers import LOCAL_MOCK_EMAIL_DOMAINS, OidcProviderId
from roadmaps_api.models import NOTE_MAX_LENGTH
from roadmaps_api.platform.runner import InvalidArgumentsError, Job
from roadmaps_api.text import is_storable, trim


def require_valid(arguments: Mapping[str, bool]) -> None:
    """Refuses every option whose value is not valid, by name alone."""
    invalid = [option for option, valid in arguments.items() if not valid]
    if invalid:
        raise InvalidArgumentsError(invalid)


def trimmed(value: str | None) -> str | None:
    return None if value is None else trim(value)


def parse_id(value: str) -> UUID | None:
    try:
        return UUID(value)
    except ValueError:
        return None


def is_reason(value: str | None) -> bool:
    """Whether an optional reason was left out, or fits the platform audit log."""
    return value is None or (0 < len(value) <= NOTE_MAX_LENGTH and is_storable(value))


def is_provider(job: Job, provider: str | None) -> bool:
    """Google, or the mock off Cloud Run; Entra waits for its verified-email decision (D13)."""
    return provider == OidcProviderId.GOOGLE or (
        provider == OidcProviderId.LOCAL_MOCK and not job.launch.hosted
    )


def is_invitable(job: Job, provider: str | None, address: EmailAddress | None) -> bool:
    """Whether the value was an address, in a domain the provider admits (D13).

    Off Cloud Run Google may have none configured, which admits any; hosted, none admits
    nobody, whatever the command requires of its configuration.
    """
    if address is None:
        return False
    domains: Collection[str] = job.config.google_allowed_hd
    if provider == OidcProviderId.LOCAL_MOCK:
        domains = LOCAL_MOCK_EMAIL_DOMAINS
    elif not domains and not job.launch.hosted:
        return True
    return any(domain_admitted(address.domain, allowed) for allowed in domains)
