"""Fail-closed `PolicyAPIRoute` and default-deny startup route verification (ADR-019, D6, D10)."""

from collections.abc import Callable, Coroutine
from pathlib import Path
from typing import Any, Final, override

from fastapi import FastAPI, Request, Response
from fastapi.dependencies.models import Dependant
from fastapi.routing import APIRoute, RouteContext, iter_route_contexts
from starlette.routing import BaseRoute, Mount, Route
from starlette.staticfiles import StaticFiles

from roadmaps_api.authz.guards import SAFE_METHODS, enforce_json_media_type, enforce_same_origin
from roadmaps_api.authz.policies import POLICY_ATTR, PolicyKind, RoutePolicy, RoutePolicyError
from roadmaps_api.authz.refusals import log_refusal
from roadmaps_api.errors import ApiError

ALLOWED_METHODS: Final = frozenset({"GET", "POST", "PUT", "PATCH", "DELETE"})

# Reviewed allow-list of public endpoints (ADR-019 _Enforcement_, STY-105 S1, D10, STY-106 D11,
# STY-123 D1, STY-172 S2).
PUBLIC_ROUTES: Final[frozenset[tuple[str, str]]] = frozenset(
    {
        ("GET", "/health"),
        ("GET", "/ready"),
        ("GET", "/api/v1/auth/providers"),
        ("POST", "/api/v1/auth/sign-in"),
        ("GET", "/api/v1/auth/callback/{provider}"),
        ("POST", "/api/v1/invitations/lookup"),
    }
)
LOCAL_OPENAPI_ROUTES: Final[frozenset[tuple[str, str]]] = frozenset(
    {
        ("GET", "/api/v1/openapi.json"),
        ("HEAD", "/api/v1/openapi.json"),
    }
)

# Reviewed allow-list of the unauthenticated public read, active only when `create_app`
# runs in public mode (ADR-019 _STY-157 amendments_), as the static routes are only in
# editor mode: mounted on the editor's host, it fails the start.
PUBLIC_READ_ROUTES: Final[frozenset[tuple[str, str]]] = frozenset(
    {("GET", "/api/v1/public/{tenantSlug}/roadmaps")}
)

# Reviewed allow-list of the editor's static routes, active only when `create_app` serves
# a static editor directory in editor mode (ADR-019 _STY-118 amendments_). Kept apart
# from `PUBLIC_ROUTES`, which hold in every mode.
STATIC_ROUTES: Final[frozenset[tuple[str, str]]] = frozenset(
    (method, path) for method in ("GET", "HEAD") for path in ("/", "/favicon.svg", "/theme-init.js")
)
# The one mount admitted, under the same condition: the built editor's hashed files, by
# its effective path format (a mount's `/{path}` tail included).
ASSETS_MOUNT_PATH_FORMAT: Final = "/assets/{path}"

_MISSING: Final = object()


def _collect_policies(dependant: Dependant, found: list[RoutePolicy]) -> None:
    for sub in dependant.dependencies:
        marker = getattr(sub.call, POLICY_ATTR, _MISSING)
        if marker is not _MISSING:
            if not isinstance(marker, RoutePolicy):
                msg = "Invalid route policy declaration"
                raise RoutePolicyError(msg)
            found.append(marker)
        _collect_policies(sub, found)


def extract_route_policy(dependant: Dependant) -> RoutePolicy:
    """Returns the route's single declared `RoutePolicy` or raises `RoutePolicyError`."""
    found: list[RoutePolicy] = []
    _collect_policies(dependant, found)
    if len(found) != 1:
        msg = f"Route must declare exactly one policy, found {len(found)}"
        raise RoutePolicyError(msg)
    return found[0]


class PolicyAPIRoute(APIRoute):
    """Enforces declared policies and state-changing guards, and logs refusals of access."""

    def __init__(
        self,
        path: str,
        endpoint: Callable[..., Any],
        *,
        methods: set[str] | list[str] | None = None,
        **kwargs: Any,  # noqa: ANN401 - forwards FastAPI APIRoute keyword arguments
    ) -> None:
        if methods is not None:
            normalized = {method.upper() for method in methods}
            if not normalized or not normalized.issubset(ALLOWED_METHODS):
                msg = f"Route {path!r} must declare a non-empty subset of allowed HTTP methods"
                raise RoutePolicyError(msg)
        super().__init__(path, endpoint, methods=methods, **kwargs)
        self.policy: RoutePolicy = extract_route_policy(self.dependant)

    @override
    def get_route_handler(self) -> Callable[[Request], Coroutine[Any, Any, Response]]:
        original_handler = super().get_route_handler()
        # Startup verification refuses include-time dependencies, so the route's own
        # `body_field` is always the effective one.
        expects_body = self.body_field is not None

        async def guarded_handler(request: Request) -> Response:
            if request.method not in SAFE_METHODS:
                enforce_same_origin(request.headers, request.app.state.editor_origin)
                enforce_json_media_type(request.headers, expects_body=expects_body)
            try:
                return await original_handler(request)
            except ApiError as error:
                log_refusal(request, error)
                raise

        return guarded_handler


def _verify_policy_route(
    ctx: RouteContext,
    methods: set[str] | None,
    path_format: str,
    allowed_public: frozenset[tuple[str, str]],
) -> None:
    if not methods or not methods.issubset(ALLOWED_METHODS):
        msg = f"Route {path_format!r} has empty or disallowed HTTP methods"
        raise RoutePolicyError(msg)
    policy = extract_route_policy(ctx.dependant)
    if getattr(ctx.dependant.dependencies[0].call, POLICY_ATTR, _MISSING) is not policy:
        msg = f"Route {path_format!r} must place its policy dependency first"
        raise RoutePolicyError(msg)
    if policy.kind is PolicyKind.PUBLIC:
        if any((method, path_format) not in allowed_public for method in methods):
            msg = f"Public route {path_format!r} is not in PUBLIC_ROUTES or the mode's own"
            raise RoutePolicyError(msg)
    elif policy.kind in {PolicyKind.TENANT_MEMBER, PolicyKind.TENANT_PERMISSION} and (
        "{tenantSlug}" not in path_format or "tenantSlug" not in ctx.param_convertors
    ):
        msg = f"Tenant-scoped route {path_format!r} must include '{{tenantSlug}}'"
        raise RoutePolicyError(msg)


def _verify_assets_mount(route: BaseRoute, path_format: str, static_dir: Path | None) -> None:
    """Admits only the reviewed `/assets` `StaticFiles` mount (ADR-019 _STY-118_)."""
    app = getattr(route, "app", None)
    if (
        static_dir is None
        or path_format != ASSETS_MOUNT_PATH_FORMAT
        or type(app) is not StaticFiles
        or app.html
        or app.follow_symlink
        or app.packages is not None
        or [Path(directory) for directory in app.all_directories] != [static_dir / "assets"]
        or getattr(route, "routes", None)
    ):
        msg = f"Mount at {path_format!r} is not the reviewed /assets StaticFiles mount"
        raise RoutePolicyError(msg)


def verify_app_routes(app: FastAPI) -> None:
    """Default-deny startup verification of every route on `app` (STY-105 D10, STY-118 D4).

    Admits only:
    1. A `PolicyAPIRoute` with non-empty methods within `ALLOWED_METHODS`, one valid
       effective policy placed first in the dependency list (no router-level or
       include-time dependency running ahead of it), `{tenantSlug}` on tenant policies,
       and, for `public()` routes, `PUBLIC_ROUTES` membership, or `PUBLIC_READ_ROUTES`
       membership only in public mode (`app.state.serves_public_read`).
    2. A plain Starlette `Route` with a non-`None`, non-empty method set whose every
       `(method, path)` is in the active allow-list: `PUBLIC_ROUTES`, local
       `/api/v1/openapi.json` only when `serves_live_openapi` is enabled, and
       `STATIC_ROUTES` only when the app serves a static editor directory
       (`app.state.static_dir`).
    3. With that directory, one `Mount` at `/assets` of a plain `StaticFiles` serving
       exactly its `assets/`, with no index page, symlink or package.

    Every other route (any other `Mount`, `Host`, `WebSocketRoute`, plain `APIRoute`,
    unknown classes) and any low-priority `frontend()` route is refused.
    """
    serves_live_openapi = bool(getattr(app.state, "serves_live_openapi", False))
    static_dir: Path | None = getattr(app.state, "static_dir", None)
    allowed_public = PUBLIC_ROUTES | LOCAL_OPENAPI_ROUTES if serves_live_openapi else PUBLIC_ROUTES
    if static_dir is not None:
        allowed_public |= STATIC_ROUTES
    policy_public = PUBLIC_ROUTES
    if getattr(app.state, "serves_public_read", False) is True:
        policy_public |= PUBLIC_READ_ROUTES
    mounts = 0

    if any(True for _ in app.router._iter_low_priority_routes()):  # noqa: SLF001 - D10
        msg = "Low-priority frontend routes are not permitted"
        raise RoutePolicyError(msg)

    for ctx in iter_route_contexts(app.routes):
        original = ctx.original_route
        methods = ctx.methods
        path_format = ctx.path_format or ""

        if type(original) is PolicyAPIRoute:
            _verify_policy_route(ctx, methods, path_format, policy_public)
        elif type(original) is Route:
            if not methods or any(
                (method, path_format) not in allowed_public for method in methods
            ):
                msg = f"Plain Starlette Route {path_format!r} is not in the public allow-list"
                raise RoutePolicyError(msg)
        elif type(original) is Mount:
            mounts += 1
            if mounts > 1:
                msg = "Only one /assets mount is permitted"
                raise RoutePolicyError(msg)
            _verify_assets_mount(original, path_format, static_dir)
        else:
            msg = f"Disallowed route class {type(original).__name__} at {path_format!r}"
            raise RoutePolicyError(msg)
