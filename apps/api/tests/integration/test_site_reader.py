"""STY-157 S5: under `roadmaps_site_reader`, PostgreSQL shows only what is published.

Proves against real PostgreSQL 18, as `roadmaps_site_reader_login` on raw `SELECT *`,
that the role's restrictive policies hide every ended publication and every snapshot but
the one an active publication pins (no older or newer draft, no `'lists'` snapshot), that
each tenant's rows stay its own, and that `tenants` shows one row, by its exact slug in
`app.public_tenant_slug`, while the role holds nothing on `memberships`; and that
`roadmaps_app` keeps its own membership lookup and never takes the public slug policy.
Every read here is the login under test's own, so each is raw SQL.
"""

from collections.abc import Generator
from contextlib import contextmanager
from dataclasses import dataclass
from uuid import UUID

import psycopg
import pytest
from psycopg import sql
from sqlalchemy import select

from roadmaps_api.authz import ShippedRoleKey
from roadmaps_api.database import (
    PERSON_SETTING,
    PUBLIC_TENANT_SLUG_SETTING,
    TENANT_SETTING,
)
from roadmaps_api.models import Publication
from tests import harness, seeding
from tools.bootstrap_database import libpq_url


@dataclass(frozen=True)
class Published:
    """Two tenants' roadmaps, and the one publication and snapshot alpha shows."""

    alpha: UUID
    beta: UUID
    member: UUID
    publication: UUID
    snapshot: UUID


@pytest.fixture
def published(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> Published:
    """Alpha's `nhs-app` published, saved, published again and saved once more.

    Its first publication is ended, and its first and last snapshots are not pinned by an
    active one. Beside it a draft roadmap never published, a retired one whose
    publication ended, and a lists snapshot; beta has a published roadmap of its own.
    """
    with harness.admin_session(worker_database) as session:
        alpha = seeding.tenant(session, "alpha").id
        beta = seeding.tenant(session, "beta").id
        member = seeding.person(session, "Alice")[0].id
        with seeding.access_change_set(session, alpha, "access"):
            roles = seeding.shipped_roles(session, alpha)
            seeding.membership(session, alpha, member, roles[ShippedRoleKey.VIEWER].id)
        with seeding.lists_change_set(session, alpha, "lists"):
            seeding.category(session, alpha, "Community")
        roadmap = seeding.roadmap(session, alpha, "nhs-app", published=True).id
        seeding.save(session, alpha, roadmap, "save:1")
        seeding.publish(session, alpha, roadmap, "publish:2")
        seeding.save(session, alpha, roadmap, "save:2")
        seeding.roadmap(session, alpha, "portal")
        retired = seeding.roadmap(session, alpha, "retired", published=True).id
        seeding.retire(session, alpha, retired, "retire")
        seeding.roadmap(session, beta, "nhs-app", published=True)
        active = session.scalars(
            select(Publication).where(
                Publication.roadmap_id == roadmap, Publication.ended_at.is_(None)
            )
        ).one()
        session.commit()
        return Published(
            alpha=alpha,
            beta=beta,
            member=member,
            publication=active.id,
            snapshot=active.snapshot_id,
        )


@contextmanager
def reading(url: str, **settings: str) -> Generator[psycopg.Connection]:
    """A transaction as the login, with each setting set for it alone."""
    with psycopg.connect(libpq_url(url)) as connection, connection.transaction():
        for name, value in settings.items():
            connection.execute("SELECT set_config(%s, %s, true)", (name, value))
        yield connection


def ids(connection: psycopg.Connection, table: str) -> set[UUID]:
    query = sql.SQL("SELECT id FROM public.{}").format(sql.Identifier(table))
    return {row[0] for row in connection.execute(query)}


def test_the_site_reader_sees_only_the_active_publication_and_the_snapshot_it_pins(
    worker_database: str, published: Published
) -> None:
    with reading(
        harness.site_reader_url(worker_database), **{TENANT_SETTING: str(published.alpha)}
    ) as connection:
        assert ids(connection, "publications") == {published.publication}
        assert ids(connection, "snapshots") == {published.snapshot}
        # The rows a raw `SELECT *` would return, whole.
        assert len(connection.execute(b"SELECT * FROM public.snapshots").fetchall()) == 1


def test_the_site_reader_sees_no_tenant_s_publications_without_one_set(
    worker_database: str, published: Published
) -> None:
    with reading(harness.site_reader_url(worker_database)) as connection:
        assert ids(connection, "publications") == set()
        assert ids(connection, "snapshots") == set()
        assert ids(connection, "categories") == set()
    with reading(
        harness.site_reader_url(worker_database), **{TENANT_SETTING: str(published.beta)}
    ) as connection:
        assert published.publication not in ids(connection, "publications")
        assert published.snapshot not in ids(connection, "snapshots")


SLUGS = {
    "no slug set": ({}, set()),
    "an empty slug": ({PUBLIC_TENANT_SLUG_SETTING: ""}, set()),
    "alpha's exact slug": ({PUBLIC_TENANT_SLUG_SETTING: "alpha"}, {"alpha"}),
    "beta's exact slug": ({PUBLIC_TENANT_SLUG_SETTING: "beta"}, {"beta"}),
    "a slug in another case": ({PUBLIC_TENANT_SLUG_SETTING: "Alpha"}, set()),
    "a slug's prefix": ({PUBLIC_TENANT_SLUG_SETTING: "alp"}, set()),
}


@pytest.mark.parametrize(("settings", "slugs"), SLUGS.values(), ids=SLUGS)
def test_the_site_reader_finds_a_tenant_by_its_exact_slug_alone(
    worker_database: str, published: Published, settings: dict[str, str], slugs: set[str]
) -> None:
    # A tenant set for the transaction shows the site reader no tenant: only the slug does.
    settings = {TENANT_SETTING: str(published.alpha), **settings}
    with reading(harness.site_reader_url(worker_database), **settings) as connection:
        found = connection.execute(b"SELECT slug FROM public.tenants").fetchall()

    assert {slug for (slug,) in found} == slugs


def test_the_site_reader_holds_nothing_on_memberships(
    worker_database: str,
    published: Published,  # noqa: ARG001 - a membership to refuse
) -> None:
    with (
        reading(harness.site_reader_url(worker_database)) as connection,
        pytest.raises(psycopg.errors.InsufficientPrivilege),
    ):
        connection.execute(b"SELECT 1 FROM public.memberships")


def test_the_application_keeps_its_member_lookup_and_never_the_public_slug_policy(
    worker_database: str, published: Published
) -> None:
    with reading(
        harness.app_url(worker_database),
        **{PERSON_SETTING: str(published.member), PUBLIC_TENANT_SLUG_SETTING: "beta"},
    ) as connection:
        found = connection.execute(b"SELECT slug FROM public.tenants").fetchall()

    assert found == [("alpha",)]
