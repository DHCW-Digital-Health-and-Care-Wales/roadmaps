"""Issues a tenant's replacement Admin invitation, and revokes any open one (STY-263).

`public.invite_admin` and `public.revoke_invitation` each write under the tenant's access
lock, or name why they refuse, which rolls back. An invitation's link is handed over once,
before the commit: the database holds only its token's hash.
"""

import logging
from collections.abc import Sequence
from typing import Any, Final
from uuid import UUID

from sqlalchemy import Row, text

from roadmaps_api.authz.policies import is_tenant_slug
from roadmaps_api.email_address import parse_ascii_address
from roadmaps_api.platform.arguments import (
    is_invitable,
    is_provider,
    is_reason,
    require_valid,
    trimmed,
)
from roadmaps_api.platform.runner import InvalidArgumentsError, Job, PlatformRefusedError
from roadmaps_api.services.idempotency import request_hash
from roadmaps_api.services.invitations import hash_invitation_token, new_invitation_token
from roadmaps_api.text import trim

logger = logging.getLogger(__name__)

# What a command that hands over an invitation's link needs of its configuration.
ISSUING_REQUIRES: Final = (
    "database_url",
    "editor_origin",
    "google_allowed_hd",
    "operator_output_secret",
)
REVOKING_REQUIRES: Final = ("database_url",)

_INVITE_ADMIN: Final = text(
    "SELECT refusal, tenant_id, invitation_id, revoked_invitation_ids FROM public.invite_admin("
    " :execution_id, :slug, :email, :provider, :token_hash, :request_hash, :reason)"
)
_REVOKE_INVITATION: Final = text(
    "SELECT refusal, tenant_id, revoked_invitation_ids FROM public.revoke_invitation("
    " :execution_id, :slug, :invitation_id, :email, :request_hash, :reason)"
)


def new_invitation_link(job: Job) -> tuple[str, bytes]:
    """A link holding a new token, and the hash that is all the database keeps of it."""
    token = new_invitation_token()
    link = f"{job.config.editor_origin}/#/invitations/accept?token={token}"
    return link, hash_invitation_token(token)


def invite_admin(job: Job) -> None:
    arguments = job.launch.arguments
    slug = arguments["--tenant-slug"]
    provider = arguments["--provider"]
    address = parse_ascii_address(trim(arguments["--email"] or ""))
    reason = trimmed(arguments["--reason"])
    require_valid(
        {
            "--tenant-slug": is_tenant_slug(slug),
            "--email": is_invitable(job, provider, address),
            "--provider": is_provider(job, provider),
            "--reason": is_reason(reason),
        }
    )

    link, token_hash = new_invitation_link(job)
    with job.transaction() as connection:
        issued = _applied(
            connection.execute(
                _INVITE_ADMIN,
                {
                    "execution_id": job.launch.execution_id,
                    "slug": slug,
                    "email": str(address),
                    "provider": provider,
                    "token_hash": token_hash,
                    # Kept for good with the change set, so never the email (D12).
                    "request_hash": request_hash({"tenant_slug": slug, "provider": provider}),
                    "reason": reason,
                },
            ).one()
        )
        output_version = job.deliver(invitation_url=link)
    logger.info(
        "platform.invitation_issued",
        extra={
            "execution_id": job.launch.execution_id,
            "tenant_id": issued.tenant_id,
            "invitation_id": issued.invitation_id,
            "revoked_invitation_ids": _logged(issued.revoked_invitation_ids),
            "provider": provider,
            "secret_version": output_version,
        },
    )
    job.print_locally(link)


def revoke_invitation(job: Job) -> None:
    arguments = job.launch.arguments
    slug = arguments["--tenant-slug"]
    raw_id, raw_email = arguments["--invitation-id"], arguments["--email"]
    if (raw_id is None) == (raw_email is None):
        raise InvalidArgumentsError(["--invitation-id", "--email"])
    invitation_id = _parse_id(raw_id or "")
    address = parse_ascii_address(trim(raw_email or ""))
    reason = trimmed(arguments["--reason"])
    require_valid(
        {
            "--tenant-slug": is_tenant_slug(slug),
            "--invitation-id": raw_id is None or invitation_id is not None,
            # In any domain: one no longer admitted may still hold an open invitation.
            "--email": raw_email is None or address is not None,
            "--reason": is_reason(reason),
        }
    )

    # Kept for good with the change set, so it says an email chose them, never which (D12).
    request = {"tenant_slug": slug, "invitation_id": None if raw_id is None else str(invitation_id)}
    with job.transaction() as connection:
        revoked = _applied(
            connection.execute(
                _REVOKE_INVITATION,
                {
                    "execution_id": job.launch.execution_id,
                    "slug": slug,
                    "invitation_id": invitation_id,
                    "email": None if address is None else str(address),
                    "request_hash": request_hash(request),
                    "reason": reason,
                },
            ).one()
        )
    logger.info(
        "platform.invitations_revoked",
        extra={
            "execution_id": job.launch.execution_id,
            "tenant_id": revoked.tenant_id,
            "revoked_invitation_ids": _logged(revoked.revoked_invitation_ids),
        },
    )


def _parse_id(value: str) -> UUID | None:
    try:
        return UUID(value)
    except ValueError:
        return None


def _logged(invitation_ids: Sequence[UUID]) -> list[str]:
    return [str(invitation_id) for invitation_id in invitation_ids]


def _applied(row: Row[Any]) -> Row[Any]:
    """What the routine wrote, or its refusal, raised so that the transaction rolls back."""
    if row.refusal is not None:
        raise PlatformRefusedError(row.refusal)
    return row
