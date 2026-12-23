"""Pinned OIDC provider registry and deployed-issuer guard (ADR-018, STY-106 S4, D1, D8, D10)."""

import ipaddress
from dataclasses import dataclass, field
from enum import StrEnum
from typing import Final
from urllib.parse import urlsplit

from roadmaps_api.email_address import EmailAddress, domain_admitted
from roadmaps_api.settings import (
    GOOGLE_ALLOWED_HD,
    GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET,
    LOCAL_MOCK_OIDC_URL,
    EditorSettings,
    parse_origin,
    refuse,
)
from roadmaps_api.url_parts import has_space_or_control, is_loopback_host

GOOGLE_CANONICAL_ISSUER: Final = "https://accounts.google.com"
GOOGLE_ACCEPTED_ISSUERS: Final = frozenset({"https://accounts.google.com", "accounts.google.com"})
GOOGLE_DISCOVERY_URL: Final = "https://accounts.google.com/.well-known/openid-configuration"
# Where Google's discovery document places its endpoints (STY-124 D3).
GOOGLE_AUTHORIZATION_ORIGIN: Final = "https://accounts.google.com"
GOOGLE_TOKEN_ORIGIN: Final = "https://oauth2.googleapis.com"  # noqa: S105 - an origin
GOOGLE_JWKS_ORIGIN: Final = "https://www.googleapis.com"

# Hosted `dev`'s mock sign-in page, on the editor's origin: `tools.dev_ingress` forwards
# this path alone to the mock's `/authorize`. No tenant or roadmap slug
# (`^[a-z0-9]+(?:-[a-z0-9]+)*$`) can start with `__` (STY-124 D2).
DEV_OIDC_PREFIX: Final = "/__dev-oidc"
DEV_OIDC_AUTHORIZE_PATH: Final = f"{DEV_OIDC_PREFIX}/authorize"

# Fixed non-HTTPS loopback issuer so both ADR-018's mock-provider guard and its
# non-HTTPS/loopback issuer guard independently refuse it wherever `admits_mock` does not
# hold (hosted `dev` admits this issuer alone: `validate_deployed_providers`), without
# coupling the issuer to any worktree port (re-exported by `tools.seed.personas`).
LOCAL_MOCK_ISSUER: Final = "http://127.0.0.1/local-mock-oidc"
# Any RFC 2606 `.example` name (STY-110 D11, D12), as `domain_admitted` reads it.
LOCAL_MOCK_EMAIL_DOMAINS: Final = frozenset({"*.example"})
LOCAL_MOCK_CLIENT_ID: Final = "roadmaps-local-mock"
LOCAL_MOCK_CLIENT_SECRET: Final = "roadmaps-local-mock-secret"  # noqa: S105 - local mock only

OIDC_SCOPES: Final = "openid email profile"


class OidcProviderId(StrEnum):
    """Enabled v1 OIDC providers accepted by `/api/v1/auth/sign-in` and callbacks."""

    GOOGLE = "google"
    LOCAL_MOCK = "local_mock"


def callback_url(editor_origin: str, provider: OidcProviderId) -> str:
    """The editor's own callback for `provider`, the only `redirect_uri` the API sends."""
    return f"{editor_origin}/api/v1/auth/callback/{provider.value}"


@dataclass(frozen=True, kw_only=True)
class EndpointPin:
    """Where a provider's discovery document may place one endpoint (STY-124 D3).

    `origin` is canonical (`parse_origin`); `path`, when set, is the only path admitted.
    """

    origin: str
    path: str | None = None

    def admits(self, url: str) -> bool:
        """Whether `url` is on this origin (no userinfo) and, if pinned, at this path."""
        try:
            parts = urlsplit(url)
        except ValueError:
            return False
        origin = parse_origin(f"{parts.scheme}://{parts.netloc}")
        if origin is None or origin.canonical != self.origin:
            return False
        return self.path is None or parts.path == self.path


@dataclass(frozen=True, kw_only=True)
class ProviderConfig:
    """Immutable configuration for one allow-listed OIDC provider."""

    provider: OidcProviderId
    canonical_issuer: str
    accepted_issuers: frozenset[str]
    discovery_url: str
    # Where discovery may place each endpoint, enforced in every environment.
    authorization_pin: EndpointPin
    token_pin: EndpointPin
    jwks_pin: EndpointPin
    client_id: str
    client_secret: str = field(repr=False)
    # Exact names, or `*.<suffix>` (`domain_admitted`): an invitation's email must match
    # one (STY-110 D8, D11). Google's are its `hd` allow-list too, checked apart at sign-in.
    allowed_email_domains: frozenset[str]
    allowed_hd: frozenset[str] | None = None
    require_email_verified: bool = True
    require_https_endpoints: bool = True
    extra_auth_params: tuple[tuple[str, str], ...] = ()

    def admits_email(self, address: EmailAddress) -> bool:
        """Whether an invitation to `address` may name this provider (STY-110 D8)."""
        return any(
            domain_admitted(address.domain, allowed) for allowed in self.allowed_email_domains
        )


def _is_unspecified_ip(hostname: str) -> bool:
    try:
        return ipaddress.ip_address(hostname.strip("[]")).is_unspecified
    except ValueError:
        return False


def is_safe_deployed_issuer(issuer: str) -> bool:
    """Whether an OIDC issuer is HTTPS on a non-loopback, non-unspecified host (ADR-018, S4)."""
    if not issuer or has_space_or_control(issuer):
        return False
    try:
        parts = urlsplit(issuer)
        _ = parts.port
    except ValueError:
        return False
    if parts.scheme != "https" or not parts.hostname:
        return False
    return not is_loopback_host(parts.hostname) and not _is_unspecified_ip(parts.hostname)


# The setting whose presence enables each provider, named when its issuer is refused.
_ENABLING_SETTING: Final = {
    OidcProviderId.GOOGLE: GOOGLE_CLIENT_ID,
    OidcProviderId.LOCAL_MOCK: LOCAL_MOCK_OIDC_URL,
}


def validate_deployed_providers(
    configs: dict[OidcProviderId, ProviderConfig], *, hosted_dev: bool = False
) -> None:
    """Fails closed if any configured provider uses a non-HTTPS or loopback issuer (S4).

    Hosted `dev` admits one such issuer, the mock's fixed one (ADR-018 _EPC-023
    amendments_).
    """
    unsafe = [
        _ENABLING_SETTING[provider]
        for provider, config in configs.items()
        if not is_safe_deployed_issuer(config.canonical_issuer)
        and not (hosted_dev and config.canonical_issuer == LOCAL_MOCK_ISSUER)
    ]
    if unsafe:
        refuse(unsafe)


def _local_mock_config(settings: EditorSettings, mock_url: str) -> ProviderConfig:
    """The mock's config, its endpoints pinned where it serves them.

    Locally, all on its own origin; in hosted `dev`, its sign-in page on the editor's
    origin, where the ingress serves it, and its token and keys on loopback.
    """
    mock_pin = EndpointPin(origin=mock_url)
    authorization_pin = (
        EndpointPin(origin=settings.editor_origin, path=DEV_OIDC_AUTHORIZE_PATH)
        if settings.is_hosted_dev
        else mock_pin
    )
    return ProviderConfig(
        provider=OidcProviderId.LOCAL_MOCK,
        canonical_issuer=LOCAL_MOCK_ISSUER,
        accepted_issuers=frozenset({LOCAL_MOCK_ISSUER}),
        discovery_url=f"{mock_url}/.well-known/openid-configuration",
        authorization_pin=authorization_pin,
        token_pin=mock_pin,
        jwks_pin=mock_pin,
        client_id=LOCAL_MOCK_CLIENT_ID,
        client_secret=LOCAL_MOCK_CLIENT_SECRET,
        allowed_email_domains=LOCAL_MOCK_EMAIL_DOMAINS,
        require_email_verified=True,
        require_https_endpoints=False,
        extra_auth_params=(),
    )


def build_provider_configs(settings: EditorSettings) -> dict[OidcProviderId, ProviderConfig]:
    """Builds enabled provider configs and re-verifies S4/D8 invariants from the settings alone."""
    configs: dict[OidcProviderId, ProviderConfig] = {}

    if settings.google_client_id is not None:
        # The mock is hosted `dev`'s only provider (ADR-018 _EPC-023 amendments_).
        if settings.is_hosted_dev:
            refuse([GOOGLE_CLIENT_ID])
        if not settings.google_client_secret:
            refuse([GOOGLE_CLIENT_SECRET])
        if not settings.google_allowed_hd:
            refuse([GOOGLE_ALLOWED_HD])
        domains = frozenset(settings.google_allowed_hd)
        configs[OidcProviderId.GOOGLE] = ProviderConfig(
            provider=OidcProviderId.GOOGLE,
            canonical_issuer=GOOGLE_CANONICAL_ISSUER,
            accepted_issuers=GOOGLE_ACCEPTED_ISSUERS,
            discovery_url=GOOGLE_DISCOVERY_URL,
            authorization_pin=EndpointPin(origin=GOOGLE_AUTHORIZATION_ORIGIN),
            token_pin=EndpointPin(origin=GOOGLE_TOKEN_ORIGIN),
            jwks_pin=EndpointPin(origin=GOOGLE_JWKS_ORIGIN),
            client_id=settings.google_client_id,
            client_secret=settings.google_client_secret,
            allowed_email_domains=domains,
            allowed_hd=domains,
            require_email_verified=True,
            require_https_endpoints=True,
            # D10: always pass prompt=select_account to Google on every sign-in start.
            extra_auth_params=(("prompt", "select_account"),),
        )

    if settings.local_mock_oidc_url is not None:
        if not settings.admits_mock:
            refuse([LOCAL_MOCK_OIDC_URL])
        configs[OidcProviderId.LOCAL_MOCK] = _local_mock_config(
            settings, settings.local_mock_oidc_url
        )

    if settings.takes_production_rules:
        validate_deployed_providers(configs, hosted_dev=settings.is_hosted_dev)

    return configs
