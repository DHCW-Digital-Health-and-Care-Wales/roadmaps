"""Database queries for tenant membership and role-permission resolution (ADR-017, ADR-019).

`AuthorisationRepository` runs under person-scoped RLS (`app.tenant_id` unset) to resolve
a tenant slug against the caller's active membership. `TenantAuthorisationRepository` is
bound to one tenant under tenant-scoped RLS (`TENANT_POLICY`) to read `role_permissions`.
Neither repository ends a transaction.
"""

from dataclasses import dataclass
from uuid import UUID

from sqlalchemy import Select, exists, select
from sqlalchemy.orm import Session

from roadmaps_api.models import Membership, Person, Role, RolePermission, Tenant


@dataclass(frozen=True, slots=True)
class ActiveMembership:
    """Resolved active membership for a person in one tenant."""

    tenant_id: UUID
    role_id: UUID


class AuthorisationRepository:
    """Person-scoped lookup resolving `{tenantSlug}` to an active membership."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def find_active_membership_by_slug(
        self, *, tenant_slug: str, person_id: UUID
    ) -> ActiveMembership | None:
        """Returns the caller's active membership for `tenant_slug`, or `None`."""
        row = self._session.execute(
            select(Tenant.id, Membership.role_id)
            .join(Membership, Membership.tenant_id == Tenant.id)
            .where(
                Tenant.slug == tenant_slug,
                Membership.person_id == person_id,
                Membership.ended_at.is_(None),
            )
        ).one_or_none()
        return ActiveMembership(tenant_id=row[0], role_id=row[1]) if row is not None else None


class TenantAuthorisationRepository:
    """Tenant-scoped lookups: a role's raw permission names, a person's active role."""

    def __init__(self, session: Session, tenant_id: UUID) -> None:
        self._session = session
        self._tenant_id = tenant_id

    def list_role_permissions(self, *, role_id: UUID) -> list[str]:
        """Returns the raw permission strings stored for `role_id` in this tenant."""
        return list(
            self._session.scalars(
                select(RolePermission.permission).where(
                    RolePermission.tenant_id == self._tenant_id,
                    RolePermission.role_id == role_id,
                )
            )
        )

    def active_role_id(self, *, person_id: UUID) -> UUID | None:
        """The role of the person's active membership in this tenant, or `None`.

        For a person a write is about, disabled or not: whether they are disabled is
        private to member managers (STY-167 D7, D8). `caller_role_id` is the caller's.
        """
        return self._session.scalars(self._active_role_id(person_id)).one_or_none()

    def caller_role_id(self, *, person_id: UUID) -> UUID | None:
        """As `active_role_id`, for a write's own caller: `None` once they are disabled."""
        return self._session.scalars(self._caller_role_id(person_id)).one_or_none()

    def hold_caller_role_id(self, *, person_id: UUID) -> UUID | None:
        """As `caller_role_id`, holding the membership `FOR SHARE` until the transaction ends.

        Ending the membership or changing its role then waits for this transaction, and
        one committed meanwhile is read as it left the row (STY-166 D4). Never
        `FOR KEY SHARE`, which neither update would wait on.
        """
        statement = self._caller_role_id(person_id).with_for_update(read=True)
        return self._session.scalars(statement).one_or_none()

    def _active_role_id(self, person_id: UUID) -> Select[UUID]:
        return select(Membership.role_id).where(
            Membership.tenant_id == self._tenant_id,
            Membership.person_id == person_id,
            Membership.ended_at.is_(None),
        )

    def _caller_role_id(self, person_id: UUID) -> Select[UUID]:
        # Never a join: `FOR SHARE` would lock the `people` row too, which `roadmaps_app`
        # may not (STY-259 D2).
        enabled = exists().where(Person.id == person_id, Person.disabled_at.is_(None))
        return self._active_role_id(person_id).where(enabled)

    def has_role(self, role_id: UUID) -> bool:
        """Whether the role is one of this tenant's."""
        statement = select(exists().where(Role.tenant_id == self._tenant_id, Role.id == role_id))
        return bool(self._session.scalar(statement))
