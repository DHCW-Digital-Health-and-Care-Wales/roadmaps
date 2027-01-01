"""The composition root: builds the API from its settings."""

import logging
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Final, NamedTuple

from fastapi import FastAPI
from opentelemetry.sdk.trace.export import SpanExporter
from starlette.middleware.body_limit import RequestBodyLimitMiddleware
from starlette.middleware.trustedhost import TrustedHostMiddleware

from roadmaps_api.authz import PolicyAPIRoute, validate_shipped_roles, verify_app_routes
from roadmaps_api.compression import EndpointGZip
from roadmaps_api.database import create_database_engine, create_sessions
from roadmaps_api.editor_files import editor_files
from roadmaps_api.errors import register_error_handlers
from roadmaps_api.identity import OidcClient, build_provider_configs
from roadmaps_api.licence import LICENCE_NAME, LICENCE_URL
from roadmaps_api.middleware import (
    API_HEADERS,
    ASSET_HEADERS,
    DOCUMENT_HEADERS,
    PUBLIC_READ_HEADERS,
    PUBLIC_REFUSAL_HEADERS,
    ROOT_FILE_HEADERS,
    EndpointHeaders,
    RequestContext,
)
from roadmaps_api.migrations import latest_revision
from roadmaps_api.openapi import shape_openapi_document
from roadmaps_api.routes import api_v1, probes, public_read, roadmaps
from roadmaps_api.services.readiness import serving_role
from roadmaps_api.services.sessions import SessionService
from roadmaps_api.settings import (
    EditorSettings,
    Settings,
    SettingsError,
    load_settings,
)
from roadmaps_api.tracing import INSTRUMENTATION, create_tracer_provider, trace_queries

logger = logging.getLogger(__name__)

# Where the production image holds the editor's built files (the root `Dockerfile`): a
# fixed path, not a setting (STY-118 D3). A checkout has none, so `pnpm api:dev` serves no
# editor file; on Cloud Run, editor mode refuses to start without them.
EDITOR_STATIC_DIR: Final = Path("/srv/roadmaps/editor")


def factory() -> FastAPI:
    """The API from the environment's settings, as uvicorn's factory, or exit 1.

    An exception left to uvicorn reaches the interpreter, or a reload worker's process,
    which prints it, with its text, on stderr; here it is logged as its type and frames.
    """
    # Python's warnings go to the JSON log, not to stderr with their text: set here, for
    # the process uvicorn runs, not in `create_app`, which tests and scripts call too.
    logging.captureWarnings(capture=True)
    try:
        settings = load_settings()
        return create_app(settings, static_dir=image_static_dir(settings))
    except SettingsError:
        # load_settings has logged each bad setting's name.
        raise SystemExit(1) from None
    except Exception:
        logger.exception("app.failed")
        raise SystemExit(1) from None


def image_static_dir(settings: Settings) -> Path | None:
    """The image's editor files for editor mode, if it holds them; else exit 1 on Cloud Run."""
    if not isinstance(settings, EditorSettings):
        return None
    if (EDITOR_STATIC_DIR / "index.html").is_file():
        return EDITOR_STATIC_DIR
    if settings.on_cloud_run:
        logger.error("app.no_editor_files")
        raise SystemExit(1)
    return None


def create_app(
    settings: Settings,
    *,
    span_exporter: SpanExporter | None = None,
    static_dir: Path | None = None,
) -> FastAPI:
    """The API; it never migrates its database, whose revision `/ready` reads.

    Its spans go to `span_exporter`, a test's, else to the settings' OTLP endpoint, if any.
    In editor mode it serves the sign-in, session and tenant routes, and the editor's
    built files from `static_dir` when given; in public mode only the probes and the
    public read (STY-118, STY-161).
    """
    validate_shipped_roles()
    # Built before anything holds a resource, so a refused provider stops the start here.
    editor = (
        _Editor(settings, OidcClient(build_provider_configs(settings)))
        if isinstance(settings, EditorSettings)
        else None
    )
    if static_dir is not None and editor is None:
        msg = "Only editor mode serves the editor's files"
        raise ValueError(msg)
    tracer_provider = create_tracer_provider(settings, span_exporter)
    tracer = tracer_provider.get_tracer(INSTRUMENTATION)
    engine = create_database_engine(settings.database_url, mode=settings.database_mode)
    trace_queries(engine, tracer)

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncGenerator[None]:
        yield
        engine.dispose()
        # Exports the spans still held.
        tracer_provider.shutdown()

    app = FastAPI(
        # Public mode's document is the public read's contract, under its licence.
        title="DHCW Roadmaps API" if editor is not None else "DHCW Roadmaps public API",
        license_info=None
        if editor is not None
        else {"name": LICENCE_NAME.en, "url": LICENCE_URL.en},
        lifespan=lifespan,
        # No docs page anywhere, so the CSP holds unchanged; the live OpenAPI JSON
        # only locally, where the editor's dev server reaches it through its proxy.
        docs_url=None,
        redoc_url=None,
        openapi_url=f"{api_v1.router.prefix}/openapi.json"
        if editor is not None and editor.settings.serves_live_openapi
        else None,
        # Off, whatever the environment holds: FastAPI's own spans carry the query string
        # and the path as sent, and it would export by OpenTelemetry's variables; the
        # API's spans are its own (`tracing`).
        telemetry={"tracing": False, "metrics": False, "logs": False, "auto_configure": False},
        # Public mode redirects no trailing slash: the redirect would carry no CORS header,
        # where its 404 is readable from any origin.
        redirect_slashes=editor is not None,
    )
    app.router.route_class = PolicyAPIRoute
    app.state.tracer = tracer
    app.state.engine = engine
    app.state.sessions = create_sessions(engine)
    # Read once, from the package's own migrations, for `/ready` to compare.
    app.state.latest_revision = latest_revision()
    # The one caller role `/ready` admits for the mode (STY-157).
    app.state.serving_role = serving_role(settings)
    register_error_handlers(app)
    app.include_router(probes.router)
    endpoint_headers = (
        _serve_public_read(app) if editor is None else _serve_editor(app, editor, static_dir)
    )
    verify_app_routes(app)
    shape_openapi_document(app)
    # Added innermost first: a request meets RequestContext, then the Host allow-list,
    # then the body limit. Both answer in Starlette's plain text, not the envelope
    # (ADR-017 _Errors_). The limit counts a body as a route reads it: no route gets more
    # than the limit, the read stopping at the message that crosses it. A route that reads
    # no body runs first: a declared oversize body is answered 413 once it answers, and a
    # streamed one gets the route's own answer (ADR-020).
    # Inside all three, one endpoint's answer is compressed (ADR-020 _STY-318 amendments_).
    app.add_middleware(EndpointGZip, endpoint=roadmaps.list_tenant_items)
    app.add_middleware(RequestBodyLimitMiddleware, max_body_size=settings.max_body_bytes)
    # The `Host` header only, never `X-Forwarded-Host`; no redirect to a `www.` name.
    app.add_middleware(
        TrustedHostMiddleware, allowed_hosts=settings.allowed_hosts, www_redirect=False
    )
    app.add_middleware(
        RequestContext,
        tracer=tracer,
        sends_hsts=settings.sends_hsts,
        endpoint_headers=endpoint_headers,
        refusal_headers=API_HEADERS if editor is not None else PUBLIC_REFUSAL_HEADERS,
    )
    return app


class _Editor(NamedTuple):
    """Editor mode's settings and the sign-in providers built from them."""

    settings: EditorSettings
    oidc_client: OidcClient


def _serve_public_read(app: FastAPI) -> EndpointHeaders:
    """Adds the public read, never a session or editor route; its header tier (STY-161)."""
    # Read by `verify_app_routes`, which admits `PUBLIC_READ_ROUTES` only with it.
    app.state.serves_public_read = True
    app.include_router(public_read.router)
    return ((public_read.read_published_roadmaps, PUBLIC_READ_HEADERS),)


def _serve_editor(app: FastAPI, editor: _Editor, static_dir: Path | None) -> EndpointHeaders:
    """Adds the editor's API routes and, from `static_dir`, its files; their header tiers."""
    settings = editor.settings
    app.state.editor_origin = settings.editor_origin
    app.state.cookie_secure = settings.cookie_secure
    app.state.session_cookie_name = settings.session_cookie_name
    app.state.transaction_cookie_prefix = settings.transaction_cookie_prefix
    app.state.format_transaction_cookie_name = settings.transaction_cookie_name
    app.state.oidc_client = editor.oidc_client
    app.state.make_session_authenticator = SessionService
    app.state.serves_live_openapi = settings.serves_live_openapi
    app.include_router(api_v1.router)
    # Read by `verify_app_routes`, which admits the static routes only with it.
    app.state.static_dir = static_dir
    if static_dir is None:
        return ()
    files = editor_files(static_dir)
    app.router.routes.extend(files.routes)
    return (
        (files.document, DOCUMENT_HEADERS),
        *((endpoint, ROOT_FILE_HEADERS) for endpoint in files.root_files),
        (files.assets, ASSET_HEADERS),
    )
