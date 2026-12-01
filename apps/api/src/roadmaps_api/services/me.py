"""Service for `GET /api/v1/me` returning person, memberships and session (D2, D13)."""

import re
from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum
from typing import Annotated, Final
from uuid import UUID

from fastapi import Depends
from sqlalchemy.orm import Session, sessionmaker

from roadmaps_api.authz import AuthenticatedPrincipal, Permission, parse_role_permissions
from roadmaps_api.database import Sessions, session_info
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.identity import GOOGLE_CANONICAL_ISSUER, LOCAL_MOCK_ISSUER
from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.repositories.me import MeRepository

_ENTRA_ISSUER_PATTERN: Final = re.compile(r"^https://login\.microsoftonline\.com/[^/]+/v2\.0$")


class IdentityProvider(StrEnum):
    """Closed set of identity providers surfaced by `/api/v1/me` (D13)."""

    GOOGLE = "google"
    ENTRA = "entra"
    LOCAL_MOCK = "local_mock"


def provider_for_issuer(issuer: str) -> IdentityProvider:
    """Maps a stored canonical `identities.issuer` URL to its wire provider enum (D13)."""
    if issuer == GOOGLE_CANONICAL_ISSUER:
        return IdentityProvider.GOOGLE
    if issuer == LOCAL_MOCK_ISSUER:
        return IdentityProvider.LOCAL_MOCK
    if _ENTRA_ISSUER_PATTERN.fullmatch(issuer):
        return IdentityProvider.ENTRA
    msg = "Unrecognised canonical identity issuer"
    raise ValueError(msg)


@dataclass(frozen=True)
class MeIdentity:
    id: UUID
    provider: IdentityProvider
    email: str
    last_sign_in_at: datetime | None
    linked_at: datetime


@dataclass(frozen=True)
class MeRole:
    id: UUID
    name: str
    system_key: str | None


@dataclass(frozen=True)
class MeMembership:
    tenant_id: UUID
    tenant_slug: str
    name: LocalisedText
    role: MeRole
    permissions: tuple[Permission, ...]


@dataclass(frozen=True)
class MeSession:
    idle_expires_at: datetime
    absolute_expires_at: datetime
    signed_in_at: datetime
    provider: IdentityProvider


@dataclass(frozen=True)
class MeProfile:
    person_id: UUID
    display_name: str
    identities: tuple[MeIdentity, ...]
    memberships: tuple[MeMembership, ...]
    session: MeSession


class MeService:
    """Reads the signed-in person's profile and active memberships in one ORM query (D7)."""

    def __init__(self, sessions: sessionmaker[Session]) -> None:
        self._sessions = sessions

    def get_me(self, principal: AuthenticatedPrincipal) -> MeProfile:
        with self._sessions(info=session_info(person_id=principal.person_id)) as session:
            person = MeRepository(session).load_person_profile(principal.person_id)
            if person is None:
                raise ApiError(ErrorCode.UNAUTHENTICATED)

            identities = tuple(
                MeIdentity(
                    id=ident.id,
                    provider=provider_for_issuer(ident.issuer),
                    email=ident.email,
                    last_sign_in_at=ident.last_sign_in_at,
                    linked_at=ident.linked_at,
                )
                for ident in sorted(person.identities, key=lambda i: i.id)
            )

            ordered_memberships = sorted(
                person.memberships,
                key=lambda m: (m.id, m.tenant_id),
            )
            memberships = tuple(
                MeMembership(
                    tenant_id=m.tenant_id,
                    tenant_slug=m.tenant.slug,
                    name=LocalisedText(en=m.tenant.name_en, cy=m.tenant.name_cy),
                    role=MeRole(
                        id=m.role.id,
                        name=m.role.name,
                        system_key=m.role.system_key,
                    ),
                    permissions=tuple(
                        sorted(
                            parse_role_permissions(
                                (rp.permission for rp in m.role.permissions),
                                tenant_id=m.tenant_id,
                                role_id=m.role.id,
                            ),
                            key=lambda p: p.value,
                        )
                    ),
                )
                for m in ordered_memberships
            )
            display_name = person.display_name

        return MeProfile(
            person_id=principal.person_id,
            display_name=display_name,
            identities=identities,
            memberships=memberships,
            session=MeSession(
                idle_expires_at=principal.idle_expires_at,
                absolute_expires_at=principal.absolute_expires_at,
                signed_in_at=principal.signed_in_at,
                provider=IdentityProvider(principal.provider),
            ),
        )


def get_me_service(sessions: Sessions) -> MeService:
    return MeService(sessions)


MeSvc = Annotated[MeService, Depends(get_me_service)]
