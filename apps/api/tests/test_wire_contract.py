"""Every route keeps the API's contract (`apps/api/AGENTS.md`, _The contract_).

`tests/wire_contract.py` holds the checks the API's own routes are held to.
"""

from roadmaps_api.app import create_app
from tests.support import make_settings
from tests.wire_contract import api_routes, route_violations


def test_every_api_route_keeps_the_contract() -> None:
    app = create_app(make_settings())
    try:
        routes = api_routes(app)
        violations = [violation for route in routes for violation in route_violations(route)]
    finally:
        app.state.engine.dispose()

    served = {(method, route.path_format) for route in routes for method in route.methods or ()}
    # Routes of each kind the checks read, so the test cannot pass by finding none.
    assert {
        ("GET", "/health"),
        ("GET", "/api/v1/auth/callback/{provider}"),
        ("PUT", "/api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/scratch"),
    } <= served
    assert len(routes) >= 20
    assert violations == []
