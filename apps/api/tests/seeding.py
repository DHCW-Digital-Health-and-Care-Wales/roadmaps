"""The seed factories with test defaults, for setting up rows a test does not exercise.

Each helper calls one factory in `tools/seed/factories.py` over a harness admin session
(`tests/integration/AGENTS.md`), filling what a test seldom cares about: a fixed
`SEED_TIME`, an identity's subject and email from the person's name, and an invitation
issued now for seven days, so it is still pending, under a fresh token. A test passes a
value only when its assertions depend on it. Write access rows inside `access_change_set`,
and families and categories inside `lists_change_set`.
"""

import re
from collections.abc import Generator
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from typing import Final
from uuid import UUID, uuid4

from sqlalchemy.orm import Session

from roadmaps_api.authz import Permission, ShippedRoleKey
from roadmaps_api.models import (
    Category,
    Family,
    Identity,
    Invitation,
    Membership,
    Person,
    Role,
    Tenant,
)
from tools.seed.factories import (
    CategoryInput,
    ChangeSetRequest,
    FamilyInput,
    IdentityInput,
    InvitationInput,
    MembershipInput,
    PersonInput,
    RoleInput,
    create_category,
    create_family,
    create_identity,
    create_invitation,
    create_membership,
    create_person_with_identity,
    create_role,
    create_shipped_roles,
    create_tenant,
    system_access_change_set,
    system_lists_change_set,
)
from tools.seed.personas import LOCAL_MOCK_ISSUER, TenantSpec

SEED_TIME: Final = datetime(2026, 11, 27, 12, 0, tzinfo=UTC)
TEST_SEED: Final = 1
INVITATION_LIFETIME: Final = timedelta(days=7)


def _handle(display_name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", display_name.lower()).strip("-")


@contextmanager
def access_change_set(session: Session, tenant_id: UUID, key: str) -> Generator[UUID]:
    """A signed-off `'system'` access change set around the writes in its block."""
    with system_access_change_set(
        session, tenant_id, ChangeSetRequest.seeded(TEST_SEED, key)
    ) as change_set_id:
        yield change_set_id


@contextmanager
def lists_change_set(session: Session, tenant_id: UUID, key: str) -> Generator[UUID]:
    """A signed-off `'system'` lists change set around the writes in its block."""
    with system_lists_change_set(
        session, tenant_id, ChangeSetRequest.seeded(TEST_SEED, key)
    ) as change_set_id:
        yield change_set_id


def tenant(session: Session, slug: str) -> Tenant:
    """A tenant named after its slug, with its access and lists scopes."""
    return create_tenant(
        session,
        TenantSpec(slug=slug, name_en=slug.title(), name_cy=slug.title()),
        created_at=SEED_TIME,
    )


def person(
    session: Session,
    display_name: str,
    *,
    issuer: str = LOCAL_MOCK_ISSUER,
    disabled_at: datetime | None = None,
) -> tuple[Person, Identity]:
    """A person and an identity whose subject and email derive from the name."""
    handle = _handle(display_name)
    return create_person_with_identity(
        session,
        PersonInput(
            display_name=display_name,
            email=f"{handle}@example.org",
            subject=handle,
            created_at=SEED_TIME,
            issuer=issuer,
            disabled_at=disabled_at,
        ),
    )


def identity(
    session: Session, person_id: UUID, *, issuer: str, subject: str, email: str | None = None
) -> Identity:
    """A further identity, from another issuer, for an existing person."""
    return create_identity(
        session,
        IdentityInput(
            person_id=person_id,
            email=email or f"{subject}@example.org",
            subject=subject,
            created_at=SEED_TIME,
            issuer=issuer,
        ),
    )


def role(
    session: Session,
    tenant_id: UUID,
    name: str,
    *permissions: Permission,
    system_key: ShippedRoleKey | None = None,
) -> Role:
    """A role holding only the permissions given; call inside `access_change_set`."""
    return create_role(
        session,
        RoleInput(
            tenant_id=tenant_id,
            name=name,
            created_at=SEED_TIME,
            system_key=system_key,
            permissions=frozenset(permissions),
        ),
    )


def shipped_roles(session: Session, tenant_id: UUID) -> dict[ShippedRoleKey, Role]:
    """The shipped roles with their permissions; call inside `access_change_set`."""
    return create_shipped_roles(session, tenant_id=tenant_id, created_at=SEED_TIME)


def membership(
    session: Session,
    tenant_id: UUID,
    person_id: UUID,
    role_id: UUID,
    *,
    ended_at: datetime | None = None,
) -> Membership:
    """A membership, ended when `ended_at` is set; call inside `access_change_set`."""
    return create_membership(
        session,
        MembershipInput(
            tenant_id=tenant_id,
            person_id=person_id,
            role_id=role_id,
            created_at=SEED_TIME,
            ended_at=ended_at,
        ),
    )


def invitation(  # noqa: PLR0913 - one keyword per invitation state
    session: Session,
    tenant_id: UUID,
    role_id: UUID,
    email: str,
    *,
    invited_by: UUID | None = None,
    platform_execution_id: str | None = None,
    revoked_by: UUID | None = None,
    redeemed_by: UUID | None = None,
) -> Invitation:
    """An invitation issued now, revoked or redeemed now by the person given.

    Issued by `invited_by`, or by the platform job `platform_execution_id`; call inside
    `access_change_set`.
    """
    now = datetime.now(UTC)
    return create_invitation(
        session,
        InvitationInput(
            tenant_id=tenant_id,
            email=email,
            role_id=role_id,
            raw_token=f"token-{uuid4().hex}",
            created_at=now,
            expires_at=now + INVITATION_LIFETIME,
            invited_by_person_id=invited_by,
            issued_by_platform_execution_id=platform_execution_id,
            revoked_at=None if revoked_by is None else now,
            revoked_by_person_id=revoked_by,
            redeemed_at=None if redeemed_by is None else now,
            redeemed_by_person_id=redeemed_by,
        ),
    )


def family(  # noqa: PLR0913 - one keyword per optional column
    session: Session,
    tenant_id: UUID,
    name_en: str,
    *,
    colour: str = "#12a3c9",
    name_cy: str | None = None,
    retired_at: datetime | None = None,
) -> Family:
    """A family, retired when `retired_at` is set; call inside `lists_change_set`."""
    return create_family(
        session,
        FamilyInput(
            tenant_id=tenant_id,
            name_en=name_en,
            name_cy=name_cy,
            colour=colour,
            created_at=SEED_TIME,
            retired_at=retired_at,
        ),
    )


def category(
    session: Session,
    tenant_id: UUID,
    name_en: str,
    *,
    name_cy: str | None = None,
    retired_at: datetime | None = None,
) -> Category:
    """A category, retired when `retired_at` is set; call inside `lists_change_set`."""
    return create_category(
        session,
        CategoryInput(
            tenant_id=tenant_id,
            name_en=name_en,
            name_cy=name_cy,
            created_at=SEED_TIME,
            retired_at=retired_at,
        ),
    )
