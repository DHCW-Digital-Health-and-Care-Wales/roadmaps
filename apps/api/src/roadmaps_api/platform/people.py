"""Looks a person up, disables or enables them, and removes a sign-in identity (STY-259).

Each acts on a person across every tenant, chosen by their ID, or by a tenant they are or
were a member of and their email. Its routine writes the platform audit log, and names why
it refuses, which rolls back. A lookup commits its audit row before anyone sees what it
found, so nothing is disclosed, and nobody is searched for, unrecorded (D5).
"""

import json
import logging
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field
from types import MappingProxyType
from typing import Any, Final
from uuid import UUID

from sqlalchemy import Row, TextClause, text

from roadmaps_api.authz.policies import is_tenant_slug
from roadmaps_api.email_address import parse_ascii_address
from roadmaps_api.platform.arguments import is_provider, is_reason, parse_id, require_valid, trimmed
from roadmaps_api.platform.runner import InvalidArgumentsError, Job, PlatformRefusedError, applied
from roadmaps_api.services.idempotency import request_hash
from roadmaps_api.services.me import IdentityProvider
from roadmaps_api.text import trim

logger = logging.getLogger(__name__)

_LOOKUP_PERSON: Final = text(
    "SELECT refusal, people FROM public.lookup_person("
    " :execution_id, :person_id, :slug, :email, :reason)"
)
_DISABLE_PERSON: Final = text(
    "SELECT refusal, person_id, revoked_session_count, revoked_invitation_ids"
    " FROM public.disable_person("
    " :execution_id, :person_id, :slug, :email, :request_hash, :reason)"
)
_ENABLE_PERSON: Final = text(
    "SELECT refusal, person_id FROM public.enable_person("
    " :execution_id, :person_id, :slug, :email, :reason)"
)
_REMOVE_IDENTITY: Final = text(
    "SELECT refusal, person_id, identity_id, revoked_session_ids"
    " FROM public.remove_identity("
    " :execution_id, :person_id, :slug, :email, :provider, :reason)"
)


@dataclass(frozen=True, kw_only=True)
class _Chosen:
    """The person the arguments choose, checked, and why the command is run."""

    person_id: UUID | None
    slug: str | None
    email: str | None = field(repr=False)
    reason: str | None = field(repr=False)


def lookup_person(job: Job) -> None:
    chosen = _chosen(job)
    with job.transaction() as connection:
        people = applied(connection.execute(_LOOKUP_PERSON, _parameters(job, chosen)).one()).people
    # Committed, so that finding nobody is recorded as well.
    if not people:
        code = "person.not_found"
        raise PlatformRefusedError(code)
    output_version = job.deliver(people=people)
    logger.info(
        "platform.person_looked_up",
        extra={"execution_id": job.launch.execution_id, "secret_version": output_version},
    )
    job.print_locally(json.dumps(job.envelope(people=people)))


def disable_person(job: Job) -> None:
    chosen = _chosen(job)
    # Kept for good with the change sets, so it says an email chose them, never which (D6).
    request = {
        "person_id": None if chosen.person_id is None else str(chosen.person_id),
        "tenant_slug": chosen.slug,
    }
    disabled = _change(job, _DISABLE_PERSON, chosen, request_hash=request_hash(request))
    logger.info(
        "platform.person_disabled",
        extra={
            "execution_id": job.launch.execution_id,
            "person_id": disabled.person_id,
            "revoked_count": disabled.revoked_session_count,
            "revoked_invitation_ids": disabled.revoked_invitation_ids,
        },
    )


def enable_person(job: Job) -> None:
    enabled = _change(job, _ENABLE_PERSON, _chosen(job))
    logger.info(
        "platform.person_enabled",
        extra={"execution_id": job.launch.execution_id, "person_id": enabled.person_id},
    )


def remove_identity(job: Job) -> None:
    provider = job.launch.arguments["--provider"]
    # Entra too, which nobody may be invited with yet: one linked to them by someone else
    # is removed here (ADR-018 _Linking identities and the move to Entra_).
    removable = provider == IdentityProvider.ENTRA or is_provider(job, provider)
    chosen = _chosen(job, {"--provider": removable})
    try:
        removed = _change(job, _REMOVE_IDENTITY, chosen, provider=provider)
    except PlatformRefusedError as error:
        if error.code == "identity.sole_remaining":
            raise PlatformRefusedError(error.code, instead="roadmaps-disable-person") from None
        raise
    logger.info(
        "platform.identity_removed",
        extra={
            "execution_id": job.launch.execution_id,
            "person_id": removed.person_id,
            "identity_id": removed.identity_id,
            "provider": provider,
            "revoked_count": len(removed.revoked_session_ids),
        },
    )


def _chosen(job: Job, others: Mapping[str, bool] = MappingProxyType({})) -> _Chosen:
    """The arguments, or `InvalidArgumentsError` naming every one refused.

    `others` says which of the command's own are valid.
    """
    arguments = job.launch.arguments
    raw_id, slug, raw_email = (
        arguments[name] for name in ("--person-id", "--tenant-slug", "--email")
    )
    given = (raw_id is not None, slug is not None, raw_email is not None)
    if given not in {(True, False, False), (False, True, True)}:
        raise InvalidArgumentsError(["--person-id", "--tenant-slug", "--email"])
    person_id = parse_id(raw_id or "")
    address = parse_ascii_address(trim(raw_email or ""))
    reason = trimmed(arguments["--reason"])
    require_valid(
        {
            "--person-id": raw_id is None or person_id is not None,
            "--tenant-slug": slug is None or is_tenant_slug(slug),
            # In any domain: they may have signed in with one no longer admitted.
            "--email": raw_email is None or address is not None,
            **others,
            "--reason": is_reason(reason),
        }
    )
    return _Chosen(
        person_id=person_id,
        slug=slug,
        email=None if address is None else str(address),
        reason=reason,
    )


def _change(job: Job, routine: TextClause, chosen: _Chosen, **own: object) -> Row[Any]:
    """Runs a routine that changes the one person chosen, and commits what it did."""
    with job.transaction() as connection:
        return applied(connection.execute(routine, _parameters(job, chosen) | own).one())


def _parameters(job: Job, chosen: _Chosen) -> dict[str, object]:
    return {
        "execution_id": job.launch.execution_id,
        "person_id": chosen.person_id,
        "slug": chosen.slug,
        "email": chosen.email,
        "reason": chosen.reason,
    }


# What each command runs, and the settings it needs.
COMMANDS: Final[Mapping[str, tuple[Callable[[Job], None], Sequence[str]]]] = {
    "lookup-person": (lookup_person, ("database_url", "operator_output_secret")),
    "disable-person": (disable_person, ("database_url",)),
    "enable-person": (enable_person, ("database_url",)),
    "remove-identity": (remove_identity, ("database_url",)),
}
