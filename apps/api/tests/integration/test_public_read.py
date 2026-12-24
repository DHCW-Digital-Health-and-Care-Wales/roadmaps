"""STY-161 S1, S2, S5 and S7: the bulk public read, as the site reader's login.

Proves against real PostgreSQL 18, through the public-mode app connected as
`roadmaps_site_reader_login`, that `GET /api/v1/public/{tenantSlug}/roadmaps` answers a
tenant's current publications whole, by natural keys alone: the pinned snapshot's
content, each list entry it names under its live name (retired ones included), in a
deterministic order, and nothing of a draft, an unpublished or retired roadmap or another
tenant; that it reads them in one `REPEATABLE READ READ ONLY` transaction; that an
unknown or malformed slug answers `404` (a malformed one before any statement) and a
tenant with nothing published `200` with no roadmap; that a snapshot of another schema
version fails loudly; and that the request is traced by its route template, its queries
its children.
"""

import re
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import date
from typing import Any, LiteralString
from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter
from opentelemetry.trace import SpanKind
from sqlalchemy import Connection
from sqlalchemy.orm import Session

from roadmaps_api.app import create_app
from roadmaps_api.models import Category, Family, Organisation, Roadmap, Tag
from tests import harness, seeding
from tests.support import (
    Lines,
    before_first,
    make_public_settings,
    server_span,
    statements_run,
    transaction_mode,
)

ROUTE = "/api/v1/public/{tenantSlug}/roadmaps"
LICENCE = {
    "name": {"en": "Open Government Licence v3.0", "cy": "Trwydded Llywodraeth Agored v3.0"},
    "url": {
        "en": "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
        "cy": "https://www.nationalarchives.gov.uk/doc/open-government-licence-cymraeg/version/3/",
    },
}
PUBLISHED_AT = "2026-11-27T12:00:00Z"
UUID_FORM = re.compile(
    r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", re.IGNORECASE
)


def public_app(worker_database: str, spans: InMemorySpanExporter | None = None) -> FastAPI:
    """The public-mode app, connected as the site reader's login."""
    settings = make_public_settings(harness.site_reader_url(worker_database))
    return create_app(settings, span_exporter=spans)


@pytest.fixture
def public(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> Iterator[TestClient]:
    with TestClient(public_app(worker_database)) as client:
        yield client


@dataclass(frozen=True)
class Catalogue:
    """Alpha's published `nhs-app`, the family renamed live and the snapshot it pins."""

    alpha: UUID
    beta: UUID
    family: UUID
    snapshot: UUID


@pytest.fixture
def catalogue(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> Catalogue:
    with harness.admin_session(worker_database) as session:
        catalogue = _seed(session)
        session.commit()
        return catalogue


def _seed(session: Session) -> Catalogue:
    """Alpha: `aardvark` and `nhs-app` published, then lists renamed and retired.

    `nhs-app`'s items are written out of order, and its draft after publishing names a
    category, tag and organisation nothing published names. Beside them `portal`, never
    published, names a family of its own; `retired` was published, then retired; beta's
    published roadmap names lists of beta's own.
    """
    alpha = seeding.tenant(session, "alpha").id
    beta = seeding.tenant(session, "beta").id
    with seeding.lists_change_set(session, alpha, "lists:1"):
        digital = seeding.family(session, alpha, "Digital", name_cy="Digidol")
        unpublished_family = seeding.family(session, alpha, "Unpublished family")
        community = seeding.category(session, alpha, "Community", position=2)
        hospital = seeding.category(session, alpha, "Hospital", position=1)
        tags = {
            name: seeding.tag(session, alpha, name, name_cy=f"{name} cy")
            for name in ("zeta", "Éclair", "Ehealth", "e-health", "Alpha", "Legacy", "Draft only")
        }
        organisations = {
            abbreviation: seeding.organisation(
                session, alpha, abbreviation, national=abbreviation == "z9"
            )
            for abbreviation in ("b2", "B1", "a3", "z9", "old", "draft")
        }
    with seeding.lists_change_set(session, beta, "lists:beta"):
        beta_family = seeding.family(session, beta, "Beta family")
        beta_category = seeding.category(session, beta, "Beta category")

    seeding.roadmap(session, alpha, "aardvark", published=True)
    nhs_app = seeding.roadmap(
        session, alpha, "nhs-app", family_id=digital.id, category_id=community.id
    ).id
    with seeding.roadmap_change_set(session, alpha, nhs_app, "items", kind="save"):
        roadmap = session.get_one(Roadmap, nhs_app)
        roadmap.title_cy = "Ap GIG"
        roadmap.status_label_en, roadmap.status_label_cy = "Live", "Byw"
        roadmap.product_lead = "A Product Lead"
        roadmap.last_updated = date(2026, 11, 1)
        roadmap.vision_en = "A vision"
        roadmap.service_description_en = "A service"
        roadmap.service_description_cy = "Gwasanaeth"
        session.flush()
        seeding.roadmap_item(session, alpha, nhs_app, "later", 1)
        seeding.roadmap_item(session, alpha, nhs_app, "now", 2, details_en="Outline\n- Nested")
        seeding.roadmap_item(
            session,
            alpha,
            nhs_app,
            "now",
            1,
            title_cy="Nawr 1",
            description_en="Described",
            expected_outcome_en="Outcome",
            expected_outcome_cy="Canlyniad",
            phase_en="Beta",
            tag_ids=[tags[name].id for name in ("zeta", "Éclair", "Ehealth", "e-health", "Alpha")],
            organisation_ids=[organisations[name].id for name in ("b2", "B1", "a3", "z9")],
        )
        seeding.roadmap_item(
            session,
            alpha,
            nhs_app,
            "recently-delivered",
            1,
            tag_ids=[tags["Legacy"].id],
            organisation_ids=[organisations["old"].id],
        )
    pinned = seeding.publish(session, alpha, nhs_app, "publish:nhs-app")
    # A draft saved after publishing, naming lists nothing published names.
    with seeding.roadmap_change_set(session, alpha, nhs_app, "draft", kind="save"):
        session.get_one(Roadmap, nhs_app).category_id = hospital.id
        session.flush()
        seeding.roadmap_item(
            session,
            alpha,
            nhs_app,
            "next",
            1,
            tag_ids=[tags["Draft only"].id],
            organisation_ids=[organisations["draft"].id],
        )

    seeding.roadmap(session, alpha, "portal", family_id=unpublished_family.id)
    retired = seeding.roadmap(session, alpha, "retired", published=True).id
    seeding.retire(session, alpha, retired, "retire")
    seeding.roadmap(
        session,
        beta,
        "beta-roadmap",
        family_id=beta_family.id,
        category_id=beta_category.id,
        published=True,
    )

    # Live renames and retirements after publishing, which the read shows at once.
    with seeding.lists_change_set(session, alpha, "lists:2"):
        session.get_one(Family, digital.id).name_en = "Digital services"
        session.get_one(Category, community.id).name_en = "Community care"
        session.get_one(Tag, tags["zeta"].id).name_cy = "Zeta newydd"
        renamed = session.get_one(Organisation, organisations["a3"].id)
        renamed.name_en = "A3 renamed"
        renamed.abbreviation_cy = "A3c"
        renamed.short_name_cy = "A3 byr"
        session.get_one(Organisation, organisations["z9"].id).abbreviation_en = None
        session.get_one(Organisation, organisations["old"].id).retired_at = seeding.SEED_TIME
        session.get_one(Tag, tags["Legacy"].id).retired_at = seeding.SEED_TIME
        session.flush()
    return Catalogue(alpha=alpha, beta=beta, family=digital.id, snapshot=pinned.snapshot_id)


def text(en: str, cy: str | None = None) -> dict[str, str | None]:
    return {"en": en, "cy": cy}


def organisation(abbreviation_en: str, **fields: Any) -> dict[str, Any]:  # noqa: ANN401
    return {
        "key": abbreviation_en.lower(),
        "abbreviation": text(abbreviation_en),
        "shortName": text(f"{abbreviation_en} short"),
        "name": text(f"{abbreviation_en} organisation"),
        "national": False,
        **fields,
    }


def item(placement: str, position: int, **fields: Any) -> dict[str, Any]:  # noqa: ANN401
    return {
        "placement": placement,
        "title": text(f"{placement} {position}"),
        "description": None,
        "expectedOutcome": None,
        "phase": None,
        "details": None,
        "tags": [],
        "organisations": [],
        **fields,
    }


def empty_fields() -> dict[str, None]:
    return dict.fromkeys(
        ("statusLabel", "productLead", "lastUpdated", "vision", "serviceDescription")
    )


ALPHA = {
    "tenant": {"slug": "alpha", "name": text("Alpha", "Alpha")},
    "licence": LICENCE,
    "roadmaps": [
        {
            "slug": "aardvark",
            "title": text("Aardvark roadmap"),
            "family": None,
            "category": None,
            **empty_fields(),
            "publishedAt": PUBLISHED_AT,
            "items": [],
        },
        {
            "slug": "nhs-app",
            "title": text("Nhs-App roadmap", "Ap GIG"),
            "family": {"name": text("Digital services", "Digidol"), "colour": "#12a3c9"},
            "category": {"key": "community", "name": text("Community care"), "position": 2},
            "statusLabel": text("Live", "Byw"),
            "productLead": "A Product Lead",
            "lastUpdated": "2026-11-01",
            "vision": text("A vision"),
            "serviceDescription": text("A service", "Gwasanaeth"),
            "publishedAt": PUBLISHED_AT,
            "items": [
                item(
                    "recently-delivered",
                    1,
                    tags=[{"name": text("Legacy", "Legacy cy")}],
                    organisations=[organisation("old")],
                ),
                item(
                    "now",
                    1,
                    title=text("now 1", "Nawr 1"),
                    description=text("Described"),
                    expectedOutcome=text("Outcome", "Canlyniad"),
                    phase=text("Beta"),
                    # By lower-cased English name, then English name, byte by byte.
                    tags=[
                        {"name": text("Alpha", "Alpha cy")},
                        {"name": text("e-health", "e-health cy")},
                        {"name": text("Ehealth", "Ehealth cy")},
                        {"name": text("zeta", "Zeta newydd")},
                        {"name": text("Éclair", "Éclair cy")},
                    ],
                    # National first, then by key, byte by byte.
                    organisations=[
                        organisation("z9", abbreviation=None, national=True),
                        organisation(
                            "a3",
                            name=text("A3 renamed"),
                            abbreviation=text("a3", "A3c"),
                            shortName=text("a3 short", "A3 byr"),
                        ),
                        organisation("B1"),
                        organisation("b2"),
                    ],
                ),
                item("now", 2, details=text("Outline\n- Nested")),
                item("later", 1),
            ],
        },
    ],
}


def test_the_read_answers_the_tenant_s_publications_whole_by_natural_keys(
    public: TestClient, catalogue: Catalogue
) -> None:
    response = public.get("/api/v1/public/alpha/roadmaps")

    assert response.status_code == 200
    assert response.json() == ALPHA
    assert UUID_FORM.search(response.text) is None
    assert "retired" not in response.text.lower()
    assert str(catalogue.alpha) not in response.text


def test_each_tenant_reads_its_own_publications_alone(
    public: TestClient, catalogue: Catalogue
) -> None:
    response = public.get("/api/v1/public/beta/roadmaps")

    assert response.status_code == 200
    body = response.json()
    assert body["tenant"]["slug"] == "beta"
    [roadmap] = body["roadmaps"]
    assert roadmap["slug"] == "beta-roadmap"
    assert roadmap["family"]["name"] == text("Beta family")
    assert roadmap["category"]["name"] == text("Beta category")
    assert str(catalogue.beta) not in response.text


def test_a_tenant_with_nothing_published_answers_no_roadmap(
    public: TestClient, worker_database: str
) -> None:
    with harness.admin_session(worker_database) as session:
        seeding.tenant(session, "empty")
        session.commit()

    response = public.get("/api/v1/public/empty/roadmaps")

    assert response.status_code == 200
    assert response.json() == {
        "tenant": {"slug": "empty", "name": text("Empty", "Empty")},
        "licence": LICENCE,
        "roadmaps": [],
    }


@pytest.mark.usefixtures("catalogue")
def test_a_slug_no_tenant_holds_is_not_found(public: TestClient) -> None:
    response = public.get("/api/v1/public/no-such-tenant/roadmaps")

    assert (response.status_code, response.json()["code"]) == (404, "request.not_found")


@pytest.mark.usefixtures("catalogue")
def test_a_malformed_slug_is_not_found_before_any_statement(public: TestClient) -> None:
    app: FastAPI = public.app  # ty: ignore[invalid-assignment] - the TestClient's own app
    with statements_run(app.state.engine) as statements:
        response = public.get("/api/v1/public/INVALID_SLUG!/roadmaps")

    assert (response.status_code, response.json()["code"]) == (404, "request.not_found")
    assert statements == []


def test_the_read_sees_one_snapshot_read_only(
    public: TestClient, catalogue: Catalogue, worker_database: str
) -> None:
    """A rename committed between the read's statements is not seen: one snapshot."""
    modes: list[tuple[str, str]] = []

    def rename_between_statements(connection: Connection) -> None:
        modes.append(transaction_mode(connection))
        with harness.admin_session(worker_database) as session:
            with seeding.lists_change_set(session, catalogue.alpha, "lists:3"):
                session.get_one(Family, catalogue.family).name_en = "Renamed mid-read"
                session.flush()
            session.commit()

    app: FastAPI = public.app  # ty: ignore[invalid-assignment] - the TestClient's own app
    with before_first(app.state.engine, "FROM families", rename_between_statements) as fired:
        response = public.get("/api/v1/public/alpha/roadmaps")

    assert fired
    assert modes == [("repeatable read", "on")]
    assert response.json()["roadmaps"][1]["family"]["name"]["en"] == "Digital services"
    # The next read sees it.
    later = public.get("/api/v1/public/alpha/roadmaps")
    assert later.json()["roadmaps"][1]["family"]["name"]["en"] == "Renamed mid-read"


UNREADABLE: dict[str, tuple[LiteralString, str]] = {
    "another schema version": (
        "UPDATE public.snapshots SET schema_version = 3 WHERE id = %s",
        "schema_version",
    ),
    "content of another shape": (
        "UPDATE public.snapshots SET content = content - 'items' WHERE id = %s",
        "content",
    ),
    "a family the tenant does not hold": (
        (
            "UPDATE public.snapshots"
            " SET content = jsonb_set(content, '{family_id}', to_jsonb(uuidv7()::text))"
            " WHERE id = %s"
        ),
        "list_entry",
    ),
}


@pytest.mark.parametrize("unreadable", UNREADABLE.values(), ids=UNREADABLE)
def test_a_snapshot_the_read_cannot_map_fails_loudly(
    public: TestClient,
    catalogue: Catalogue,
    worker_database: str,
    lines: Lines,
    unreadable: tuple[LiteralString, str],
) -> None:
    planted, reason = unreadable
    with harness.admin(worker_database) as connection:
        # The snapshot's own triggers refuse a change: a replica session runs none.
        connection.execute("SET session_replication_role = replica")
        connection.execute(planted, (catalogue.snapshot,))

    response = public.get("/api/v1/public/alpha/roadmaps")

    assert (response.status_code, response.json()["code"]) == (500, "server.internal_error")
    assert "nhs-app" not in response.text
    [refused] = [
        line for line in lines.read() if line.get("message") == "public_read.snapshot_unreadable"
    ]
    assert refused["level"] == "error"
    assert refused["tenant_id"] == str(catalogue.alpha)
    assert refused["snapshot_id"] == str(catalogue.snapshot)
    assert refused["reason"] == reason


def test_the_read_is_traced_by_its_route_template_its_queries_its_children(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
    catalogue: Catalogue,  # noqa: ARG001 - something to read
    spans: InMemorySpanExporter,
) -> None:
    with TestClient(public_app(worker_database, spans)) as client:
        response = client.get("/api/v1/public/alpha/roadmaps")

    assert response.status_code == 200
    server = server_span(spans)
    assert server.name == f"GET {ROUTE}"
    assert server.attributes is not None
    assert server.attributes["http.route"] == ROUTE
    queries = [span for span in spans.get_finished_spans() if span.kind is SpanKind.CLIENT]
    assert queries
    assert server.context is not None
    for query in queries:
        assert query.parent is not None
        assert query.parent.span_id == server.context.span_id
        assert "alpha" not in query.to_json()


# STY-161 S3: the public tier, by the endpoint that answered (ADR-020 _STY-157 amendments_).
PUBLIC_READ_HEADERS = {
    "cache-control": "public, max-age=300",
    "access-control-allow-origin": "*",
    "cross-origin-resource-policy": "cross-origin",
    "link": (
        "<https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/>; "
        'rel="license"'
    ),
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
    "strict-transport-security": "max-age=31536000",
}


@pytest.mark.usefixtures("catalogue")
def test_the_read_s_answer_is_public_cacheable_and_licensed(public: TestClient) -> None:
    public.cookies.set("__Host-session", "a-session")
    response = public.get(
        "/api/v1/public/alpha/roadmaps",
        headers={"Origin": "https://elsewhere.example", "Sec-Fetch-Site": "cross-site"},
    )

    assert response.status_code == 200
    for name, value in PUBLIC_READ_HEADERS.items():
        assert response.headers.get(name) == value
    names = set(response.headers.keys())
    for absent in ("set-cookie", "access-control-allow-credentials", "vary", "etag"):
        assert absent not in names
    assert {name for name in names if name.startswith("access-control-")} == {
        "access-control-allow-origin"
    }
