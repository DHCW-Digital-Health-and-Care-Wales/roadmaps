"""Shared paths for the infra unit tests: the scripts they test live beside the configs
that run them, under infra/cloudbuild/scripts/ and infra/bootstrap/policy-check/."""

import sys
from pathlib import Path

INFRA = Path(__file__).resolve().parents[1]
for directory in (INFRA / "cloudbuild" / "scripts", INFRA / "bootstrap" / "policy-check"):
    sys.path.insert(0, str(directory))
