"""One-shot public-mode read for full-stack E2E proofs (`STY-218` S5, D1).

Runs `GET /api/v1/public/{tenantSlug}/roadmaps` in-process through the real FastAPI app
configured by `apps/api/scripts/api.sh public-read-e2e <tenant-slug>` under
`ROADMAPS_SERVE_MODE=public` as `roadmaps_site_reader_login` (`ADR-015`, `ADR-019`).
"""

from __future__ import annotations

import json
import sys
from http import HTTPStatus

from fastapi.testclient import TestClient

from roadmaps_api.app import create_app
from roadmaps_api.settings import load_settings


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    if len(args) != 1 or not args[0].strip():
        sys.stderr.write("usage: python -m tools.public_read <tenant-slug>\n")
        return 2
    tenant_slug = args[0]
    with TestClient(create_app(load_settings())) as client:
        response = client.get(f"/api/v1/public/{tenant_slug}/roadmaps")
        if response.status_code != HTTPStatus.OK:
            sys.stderr.write(
                f"GET /api/v1/public/{tenant_slug}/roadmaps -> "
                f"{response.status_code}: {response.text}\n"
            )
            return 1
        sys.stdout.write(json.dumps(response.json()))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
