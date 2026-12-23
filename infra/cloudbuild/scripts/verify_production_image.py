"""Verifies a production image's provenance by hand, before an operator copies it into
`pre-prod` or `prod` (docs/operations/google-cloud-hosting.md): the same check as
deploy-dev's, against the same pinned key (provenance.py).

    gcloud artifacts docker images describe "$SOURCE" --show-provenance --format=json \\
      | python3 verify_production_image.py --digest sha256:<digest> --commit <sha> \\
          --trigger-uri projects/<number>/locations/<region>/triggers/<id>

Prints one line and exits 0 only when a provenance of that digest verifies as build-prod's
build of that commit on main. Standard library and openssl only; its unit tests are
infra/tests/test_provenance.py.
"""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Sequence

from deploy_dev import PROVENANCE_REPOSITORY, load_pinned_key, load_pipeline
from provenance import Expectation, ProvenanceError, verify_described


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Verify a production image's provenance.")
    parser.add_argument("--digest", required=True)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--trigger-uri", required=True)
    args = parser.parse_args(argv)

    expected = Expectation(
        digest=args.digest.removeprefix("sha256:"),
        repository=PROVENANCE_REPOSITORY,
        config_path=load_pipeline().repo_triggers["build-prod"][1],
        trigger_uri=args.trigger_uri,
        commit=args.commit,
    )
    try:
        verify_described(json.load(sys.stdin), load_pinned_key(), expected)
    except (ProvenanceError, ValueError) as error:
        print(f"REFUSED: {error}", file=sys.stderr)
        return 1
    print(f"VERIFIED: sha256:{expected.digest} is build-prod's build of {expected.commit}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
