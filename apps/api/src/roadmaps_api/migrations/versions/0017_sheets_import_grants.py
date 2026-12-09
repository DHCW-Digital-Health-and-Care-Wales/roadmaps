"""What the temporary Google Sheets import needs to write as the owner (STY-165 S1).

The import (`roadmaps-import-sheets`, `roadmaps_api.sheets_import`) runs once per tenant
as a login of `roadmaps_migrator`, switched to `roadmaps_owner`, under forced row-level
security (ADR-015 _STY-165 amendments_). It writes each tenant's first lists, roadmaps and
publications through the internal, non-person change-set routines, as a `'system'` actor:

- `open_lists_change_set_internal` accepts `'import'` and `'migration'` beside
  `'list_change'`, lifting `0004`'s interim guard (STY-115 D7) now that lists sign-offs
  store snapshots; `open_lists_change_set`, which `roadmaps_app` calls, still opens only
  `'list_change'`, for the session's person. `roadmaps_history_definer` owns the routine,
  so it replaces it as that role (`ddl.as_definer`), keeping its owner and grants; its
  `CREATE OR REPLACE` statement is in `0017_sheets_import_grants.sql`, run as written.
- `roadmaps_history_definer` grants `EXECUTE` on the lists and roadmap internal open and
  sign-off routines to `roadmaps_owner` and no other role, as it already grants the owner
  the access ones (which the auth and platform definers hold too); no caller role is
  granted anything.
- `tenants` gains a `FOR SELECT TO roadmaps_owner` policy finding one row by its exact
  slug in `app.public_tenant_slug`, as `roadmaps_site_reader`'s does, and none with the
  setting unset or empty, so the import resolves `--tenant-slug` under forced row-level
  security. No other role's policy changes.

The grants and the policy are temporary: `EPC-028` item 4 revokes and drops them with the
importer after cut-over. The two kinds stay, since ADR-015 _History_'s data fixes open
`'migration'` lists change sets.

The version before this one, which serves while a deploy migrates, never opens a lists
change set but as a person, never calls the internal routines and never reads `tenants`
as the owner, so it runs unchanged against this schema.
"""

from collections.abc import Sequence
from typing import Final

from alembic import op

from roadmaps_api.database import PUBLIC_TENANT_SLUG_SETTING
from roadmaps_api.migrations import UpgradeOnlyError, ddl
from roadmaps_api.roles import HISTORY_DEFINER_ROLE, OWNER_ROLE

revision: str = "0017_sheets_import_grants"
down_revision: str | None = "0016_publication_published_at"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

INTERNAL_ROUTINES: Final = (
    "public.open_lists_change_set_internal(uuid, text, text, uuid, text, text, bytea, text, uuid)",
    "public.sign_off_lists_change_set_internal(uuid, uuid)",
    (
        "public.open_roadmap_change_set_internal"
        "(uuid, uuid, text, text, uuid, text, text, bytea, text, uuid)"
    ),
    "public.sign_off_roadmap_change_set_internal(uuid, uuid)",
)


def upgrade() -> None:
    with ddl.as_definer(HISTORY_DEFINER_ROLE):
        ddl.create_routines(revision)
        for routine in INTERNAL_ROUTINES:
            op.execute(f"GRANT EXECUTE ON FUNCTION {routine} TO {OWNER_ROLE}")
    op.execute(
        f"CREATE POLICY sheets_import_owner_slug_select ON public.tenants"
        f" FOR SELECT TO {OWNER_ROLE}"
        f" USING (slug = NULLIF(current_setting('{PUBLIC_TENANT_SLUG_SETTING}', true), ''))"
    )


def downgrade() -> None:
    raise UpgradeOnlyError
