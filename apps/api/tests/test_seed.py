"""Unit tests for deterministic IDs, tokens, Welsh helpers, personas, seed guards and the CLI.

The CLI's summary, printing only pending invitations' tokens, is `integration/test_seed.py`'s.
"""

import base64
import hashlib
import ipaddress
import tomllib
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path
from urllib.parse import urlsplit

import pytest

from roadmaps_api.services.invitations import hash_invitation_token
from roadmaps_api.settings import ENV, SettingsError
from tests.support import DOWN_DATABASE_URL, Lines
from tools.local_db import ADMIN_DATABASE_URL
from tools.seed.cli import main
from tools.seed.deterministic import (
    DEFAULT_SEED,
    derive_invitation_token,
    deterministic_uuidv7,
    request_hash_for,
)
from tools.seed.guards import pinned_host
from tools.seed.personas import (
    CWM_AUR_SLUG,
    DHCW_SLUG,
    GLAN_MOR_SLUG,
    LOCAL_MOCK_ISSUER,
    NAMED_PERSONAS,
    UNINVITED_PERSONA,
    active_tenant_roles,
)
from tools.seed.roadmap_seeding import assert_can_create_roadmap, assert_can_edit_roadmap
from tools.seed.welsh import create_faker, example_email, welsh_name_parts

API_DIR = Path(__file__).parent.parent
SECRET = "SECRET-SEED-VALUE-91e2"  # noqa: S105 - planted, to prove no secret leaks
LOCAL_URL = f"postgresql+psycopg://roadmaps:{SECRET}@127.0.0.1:5432/roadmaps"


def test_faker_is_declared_only_in_the_dev_tools_group_the_dev_group_includes() -> None:
    pyproject = tomllib.loads((API_DIR / "pyproject.toml").read_text(encoding="utf-8"))
    runtime_deps: list[str] = pyproject["project"]["dependencies"]
    groups = pyproject["dependency-groups"]

    assert not any(dep.lower().startswith("faker") for dep in runtime_deps)
    assert any(dep.lower().startswith("faker") for dep in groups["dev-tools"])
    assert {"include-group": "dev-tools"} in groups["dev"]


def test_deterministic_uuidv7_is_rfc9562_stable_and_time_ordered() -> None:
    earlier = datetime(2025, 1, 15, 9, 0, 0, tzinfo=UTC)
    later = earlier + timedelta(seconds=5)

    first = deterministic_uuidv7("tenant:dhcw", earlier)
    repeated = deterministic_uuidv7("tenant:dhcw", earlier)
    other_namespace = deterministic_uuidv7("tenant:cwm-aur", earlier)
    later_id = deterministic_uuidv7("tenant:dhcw", later)

    assert first == repeated
    assert first != other_namespace
    assert first < later_id
    for generated in (first, other_namespace, later_id):
        assert generated.version == 7
        assert generated.variant == uuid.RFC_4122


def test_invitation_token_derivation_is_256_bit_deterministic_and_sha256_hashed() -> None:
    token_a = derive_invitation_token(DEFAULT_SEED, "dhcw:pending")
    token_a_repeat = derive_invitation_token(DEFAULT_SEED, "dhcw:pending")
    token_other_seed = derive_invitation_token(DEFAULT_SEED + 1, "dhcw:pending")
    token_other_label = derive_invitation_token(DEFAULT_SEED, "dhcw:revoked")

    assert token_a == token_a_repeat
    assert token_a != token_other_seed
    assert token_a != token_other_label

    hash_a = hash_invitation_token(token_a)
    assert len(hash_a) == 32
    assert hash_a == hashlib.sha256(token_a.encode("ascii")).digest()
    assert hash_a != hash_invitation_token(token_other_seed)

    padded = token_a + "=" * (-len(token_a) % 4)
    assert len(base64.urlsafe_b64decode(padded)) == 32

    req_hash = request_hash_for(DEFAULT_SEED, "seed:dhcw:bootstrap")
    assert len(req_hash) == 32
    assert req_hash == request_hash_for(DEFAULT_SEED, "seed:dhcw:bootstrap")
    assert req_hash != request_hash_for(DEFAULT_SEED + 1, "seed:dhcw:bootstrap")


def test_welsh_helper_is_deterministic_per_seed_and_uses_example_domain() -> None:
    faker_a = create_faker(DEFAULT_SEED)
    faker_b = create_faker(DEFAULT_SEED)
    faker_c = create_faker(DEFAULT_SEED + 17)

    names_a = [welsh_name_parts(faker_a) for _ in range(6)]
    names_b = [welsh_name_parts(faker_b) for _ in range(6)]
    names_c = [welsh_name_parts(faker_c) for _ in range(6)]

    assert names_a == names_b
    assert names_a != names_c

    email = example_email("Siân", "O'Connor-Davies", index=1, domain="dhcw.example")
    assert email == "sian.oconnor-davies.1@dhcw.example"
    assert email.endswith(".example")


def test_every_persona_signs_in_through_the_loopback_mock_with_an_example_address() -> None:
    # Loopback and plain HTTP, so both ADR-018 issuer guards refuse it outside local.
    parts = urlsplit(LOCAL_MOCK_ISSUER)
    assert parts.scheme == "http"
    assert parts.hostname is not None
    assert ipaddress.ip_address(parts.hostname).is_loopback

    all_specs = (*NAMED_PERSONAS, UNINVITED_PERSONA)
    assert len({spec.subject for spec in all_specs}) == len(all_specs)
    assert len({spec.email for spec in all_specs}) == len(all_specs)
    assert all(spec.issuer == LOCAL_MOCK_ISSUER for spec in all_specs)
    assert all(spec.email.endswith(".example") for spec in all_specs)


def test_roadmap_author_guards_enforce_shipped_permissions() -> None:
    roles = active_tenant_roles()
    assert (DHCW_SLUG, "dhcw_disabled_person") not in roles
    assert (DHCW_SLUG, "dhcw_ended_member") not in roles
    assert (CWM_AUR_SLUG, "cross_trust_lead") not in roles
    assert (GLAN_MOR_SLUG, "glan_mor_ended_member") not in roles

    assert_can_create_roadmap(roles, DHCW_SLUG, "dhcw_admin_primary")
    assert_can_create_roadmap(roles, DHCW_SLUG, "dhcw_product_lead")
    with pytest.raises(ValueError, match="cannot create"):
        assert_can_create_roadmap(roles, DHCW_SLUG, "dhcw_viewer")
    with pytest.raises(ValueError, match="cannot create"):
        assert_can_create_roadmap(roles, GLAN_MOR_SLUG, "glan_mor_ended_member")

    assert_can_edit_roadmap(roles, DHCW_SLUG, "dhcw_admin_primary", slug="any", active_leads=set())
    assert_can_edit_roadmap(
        roles,
        DHCW_SLUG,
        "dhcw_product_lead",
        slug="nhs-wales-app",
        active_leads={"dhcw_product_lead"},
    )
    for forbidden_key in (
        "dhcw_viewer",
        "dhcw_unassigned_lead",
        "dhcw_disabled_person",
        "dhcw_ended_member",
        "cwm_aur_admin",
    ):
        with pytest.raises(ValueError, match="cannot edit"):
            assert_can_edit_roadmap(
                roles,
                DHCW_SLUG,
                forbidden_key,
                slug="nhs-wales-app",
                active_leads={"dhcw_product_lead"},
            )


def test_pinned_host_takes_a_loopback_url_and_refuses_a_query(lines: Lines) -> None:
    # `validated_admin_url`'s own cases are `test_local_db.py`'s.
    assert pinned_host(LOCAL_URL) == "127.0.0.1"

    with pytest.raises(SettingsError) as raised:
        pinned_host(f"{LOCAL_URL}?hostaddr=10.0.0.5")
    assert raised.value.invalid == [ADMIN_DATABASE_URL]
    [line] = lines.read()
    assert line["invalid_settings"] == [ADMIN_DATABASE_URL]


def test_cli_main_refuses_bad_environment_without_leaking_secret(lines: Lines) -> None:
    code = main(
        argv=[],
        environ={ENV: "production", "CLOUD_RUN_JOB": SECRET, ADMIN_DATABASE_URL: LOCAL_URL},
    )
    assert code == 1
    [line] = lines.read()
    assert line["invalid_settings"] == [ENV, "CLOUD_RUN_JOB"]
    assert SECRET not in str(line)


def test_cli_logs_failure_without_raw_exception_message(lines: Lines) -> None:
    code = main(argv=[], environ={ENV: "local", ADMIN_DATABASE_URL: DOWN_DATABASE_URL})
    assert code == 1
    [line] = lines.read()
    assert line["message"] == "seed.failed"
    assert line["logger"] == "roadmaps_api.seed"
    assert "exception_message" not in line
