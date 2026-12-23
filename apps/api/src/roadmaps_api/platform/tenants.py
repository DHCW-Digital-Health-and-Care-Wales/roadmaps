"""Creates a tenant: its scopes, shipped roles and first Admin invitation (STY-104 S1).

`public.create_tenant` writes them in one transaction, which commits only once the
invitation's link has been handed over. The link's token is kept nowhere but there: the
database holds its hash.
"""

import json
import logging
from collections.abc import Collection
from dataclasses import dataclass, field
from typing import Final
from uuid import UUID

from psycopg.errors import UniqueViolation
from sqlalchemy import Connection, text
from sqlalchemy.exc import IntegrityError

from roadmaps_api.authz import SHIPPED_ROLE_NAMES, SHIPPED_ROLES
from roadmaps_api.authz.policies import is_tenant_slug
from roadmaps_api.email_address import EmailAddress, domain_admitted, parse_ascii_address
from roadmaps_api.identity.providers import LOCAL_MOCK_EMAIL_DOMAINS, OidcProviderId
from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.models import NOTE_MAX_LENGTH, RESERVED_TENANT_SLUGS, TENANT_NAME_MAX_LENGTH
from roadmaps_api.platform.runner import InvalidArgumentsError, Job, PlatformRefusedError
from roadmaps_api.services.idempotency import request_hash
from roadmaps_api.services.invitations import hash_invitation_token, new_invitation_token
from roadmaps_api.text import is_storable, trim

logger = logging.getLogger(__name__)

REQUIRES: Final = ("database_url", "editor_origin", "google_allowed_hd", "operator_output_secret")

_CREATE_TENANT: Final = text(
    "SELECT tenant_id, invitation_id FROM public.create_tenant("
    " :execution_id, :slug, :name_en, :name_cy, CAST(:roles AS jsonb), :email, :provider,"
    " :token_hash, :request_hash, :reason)"
)


@dataclass(frozen=True, kw_only=True)
class NewTenant:
    """The command's arguments, checked and normalised."""

    slug: str
    name: LocalisedText
    email: str = field(repr=False)
    provider: str
    reason: str | None = field(repr=False)


def create_tenant(job: Job) -> None:
    tenant = _new_tenant(job)
    token = new_invitation_token()
    link = f"{job.config.editor_origin}/#/invitations/accept?token={token}"
    execution_id = job.launch.execution_id
    try:
        with job.transaction() as connection:
            tenant_id, invitation_id = _created(
                connection, tenant, execution_id, hash_invitation_token(token)
            )
            secret_version = job.deliver(invitation_url=link)
    except IntegrityError as error:
        if _is_slug_taken(error):
            code = "tenant.slug_taken"
            raise PlatformRefusedError(code) from None
        raise
    logger.info(
        "platform.tenant_created",
        extra={
            "execution_id": execution_id,
            "tenant_id": tenant_id,
            "invitation_id": invitation_id,
            "provider": tenant.provider,
            "secret_version": secret_version,
        },
    )
    job.print_locally(link)


def _new_tenant(job: Job) -> NewTenant:
    """The arguments, or `InvalidArgumentsError` naming every one refused."""
    arguments = job.launch.arguments
    slug = arguments["--tenant-slug"]
    name_en = trim(arguments["--name-en"] or "")
    name_cy = _trimmed(arguments["--name-cy"])
    provider = arguments["--provider"]
    address = parse_ascii_address(trim(arguments["--email"] or ""))
    reason = _trimmed(arguments["--reason"])
    invalid = [
        option
        for option, valid in (
            ("--tenant-slug", is_tenant_slug(slug) and slug not in RESERVED_TENANT_SLUGS),
            ("--name-en", _is_name(name_en)),
            ("--name-cy", name_cy is None or _is_name(name_cy)),
            ("--email", address is not None and _is_invitable(job, provider, address)),
            ("--provider", _is_provider(job, provider)),
            ("--reason", reason is None or _is_reason(reason)),
        )
        if not valid
    ]
    if invalid:
        raise InvalidArgumentsError(invalid)
    return NewTenant(
        slug=str(slug),
        name=LocalisedText(en=name_en, cy=name_cy),
        email=str(address),
        provider=str(provider),
        reason=reason,
    )


def _trimmed(value: str | None) -> str | None:
    return None if value is None else trim(value)


def _is_name(value: str) -> bool:
    # Printable text is storable too: neither a NUL nor a lone surrogate is printable.
    return 0 < len(value) <= TENANT_NAME_MAX_LENGTH and value.isprintable()


def _is_reason(value: str) -> bool:
    return 0 < len(value) <= NOTE_MAX_LENGTH and is_storable(value)


def _is_provider(job: Job, provider: str | None) -> bool:
    """Google, or the mock off Cloud Run; Entra waits for its verified-email decision (D13)."""
    return provider == OidcProviderId.GOOGLE or (
        provider == OidcProviderId.LOCAL_MOCK and not job.launch.hosted
    )


def _is_invitable(job: Job, provider: str | None, address: EmailAddress) -> bool:
    """Whether the provider's domains admit the address (D13).

    Off Cloud Run Google may have none configured, which admits any; hosted, none admits
    nobody, whatever the command requires of its configuration.
    """
    domains: Collection[str] = job.config.google_allowed_hd
    if provider == OidcProviderId.LOCAL_MOCK:
        domains = LOCAL_MOCK_EMAIL_DOMAINS
    elif not domains and not job.launch.hosted:
        return True
    return any(domain_admitted(address.domain, allowed) for allowed in domains)


def _created(
    connection: Connection, tenant: NewTenant, execution_id: str, token_hash: bytes
) -> tuple[UUID, UUID]:
    """The new tenant's ID and its invitation's, or refuses an execution that made one."""
    roles = {
        key: {"name": SHIPPED_ROLE_NAMES[key], "permissions": sorted(permissions)}
        for key, permissions in SHIPPED_ROLES.items()
    }
    # Kept for good with the change set, so never the email, even hashed (D12).
    request = {
        "tenant_slug": tenant.slug,
        "name_en": tenant.name.en,
        "name_cy": tenant.name.cy,
        "provider": tenant.provider,
    }
    row = connection.execute(
        _CREATE_TENANT,
        {
            "execution_id": execution_id,
            "slug": tenant.slug,
            "name_en": tenant.name.en,
            "name_cy": tenant.name.cy,
            "roles": json.dumps(roles),
            "email": tenant.email,
            "provider": tenant.provider,
            "token_hash": token_hash,
            "request_hash": request_hash(request),
            "reason": tenant.reason,
        },
    ).one_or_none()
    if row is None:
        code = "execution.already_applied"
        raise PlatformRefusedError(code)
    return row.tenant_id, row.invitation_id


def _is_slug_taken(error: IntegrityError) -> bool:
    cause = error.orig
    return isinstance(cause, UniqueViolation) and cause.diag.constraint_name == "uq_tenants_slug"
