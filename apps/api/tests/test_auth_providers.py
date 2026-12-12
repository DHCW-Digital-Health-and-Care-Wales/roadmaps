"""STY-171 S1: `GET /api/v1/auth/providers` lists enabled providers and domains."""

from dataclasses import replace
from typing import Final

import pytest

from tests.support import RESPONSE_HEADERS, make_settings, serving

# Never dialled: discovery is fetched only when a sign-in starts.
LOCAL_MOCK_URL: Final = "http://127.0.0.1:1"
GOOGLE_CLIENT_ID: Final = "roadmaps-test.apps.googleusercontent.com"
GOOGLE_CLIENT_SECRET: Final = "google-client-secret-PLANTED"  # noqa: S105 - test value

GOOGLE = {"id": "google", "allowedEmailDomains": ["care.example", "dhcw.example"]}
MOCK = {"id": "local_mock", "allowedEmailDomains": ["*.example"]}


@pytest.mark.parametrize(
    ("google", "local_mock", "expected"),
    [
        (False, False, []),
        (False, True, [MOCK]),
        (True, False, [GOOGLE]),
        (True, True, [GOOGLE, MOCK]),
    ],
)
def test_providers_lists_enabled_providers_and_domains_only_in_order(
    *, google: bool, local_mock: bool, expected: list[dict[str, object]]
) -> None:
    settings = make_settings(local_mock_oidc_url=LOCAL_MOCK_URL if local_mock else None)
    if google:
        settings = replace(
            settings,
            google_client_id=GOOGLE_CLIENT_ID,
            google_client_secret=GOOGLE_CLIENT_SECRET,
            google_allowed_hd=("dhcw.example", "care.example"),
        )

    # Public and safe: no session, and no same-origin header.
    with serving(settings) as client:
        response = client.get("/api/v1/auth/providers")

    assert response.status_code == 200
    # Exact response: never an issuer, a discovery address or a client's ID or secret.
    assert response.json() == {"providers": expected}
    assert RESPONSE_HEADERS.items() <= response.headers.items()
