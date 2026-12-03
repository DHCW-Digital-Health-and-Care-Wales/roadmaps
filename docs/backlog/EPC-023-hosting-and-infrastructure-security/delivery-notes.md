# EPC-023 delivery notes

What agents delivering or reviewing this epic's stories need; see `docs/AGENTS.md`.

- **The production image's proof is one script**: `scripts/container/verify-image.sh`,
  which GitHub Actions' `container-verify` runs and `STY-125`'s Cloud Build `build-prod`
  is to run. Extend it for a new image property rather than adding a parallel check; its
  HTTP checks (`scripts/container/http_checks.py`) run inside the container with the
  image's own Python, since Cloud Build's Docker step has none (STY-118's _Contract for
  dependents_, archived).
