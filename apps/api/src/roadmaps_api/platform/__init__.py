"""Platform operator commands, each a console script of its own (ADR-019 _Platform operators_).

`roadmaps-<command>` runs hosted as its own Cloud Run Job, as the platform login, and
locally through `apps/api/scripts/api.sh`. Its entry module (such as `create_tenant`) imports only
the standard library until `launch` has checked where it runs; then `runner` reads its
configuration (`config`), runs its work and hands its output over (`delivery`).
"""
