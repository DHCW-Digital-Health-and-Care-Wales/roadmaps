"""ADR-019's shipped roles: what each holds, checked against the permission catalogue."""

from typing import cast

import pytest

from roadmaps_api.authz import SHIPPED_ROLES, Permission, ShippedRoleKey, validate_shipped_roles


def test_each_shipped_role_holds_exactly_adr_019_s_permissions() -> None:
    # The authorisation sweeps read their expectations from `SHIPPED_ROLES`, so this is
    # the one check that a widened role goes red.
    assert dict(SHIPPED_ROLES) == {
        ShippedRoleKey.ADMIN: frozenset(Permission) - {Permission.ROADMAPS_EDIT},
        ShippedRoleKey.PRODUCT_LEAD: frozenset(
            {
                Permission.ROADMAPS_CREATE,
                Permission.ROADMAPS_EDIT,
                Permission.ROADMAPS_PUBLISH,
                Permission.TAGS_EDIT,
            }
        ),
        ShippedRoleKey.VIEWER: frozenset(),
    }


def test_validate_shipped_roles_accepts_the_catalogue_and_rejects_corrupted_roles() -> None:
    validate_shipped_roles()

    with pytest.raises(ValueError, match="missing"):
        validate_shipped_roles(roles={ShippedRoleKey.ADMIN: frozenset()})
    with pytest.raises(ValueError, match="unknown"):
        validate_shipped_roles(
            roles={
                ShippedRoleKey.ADMIN: frozenset({cast("Permission", "bogus:perm")}),
                ShippedRoleKey.PRODUCT_LEAD: frozenset(),
                ShippedRoleKey.VIEWER: frozenset(),
            }
        )
    with pytest.raises(TypeError, match="Permission"):
        validate_shipped_roles(
            roles={
                ShippedRoleKey.ADMIN: frozenset({cast("Permission", str(Permission.LISTS_EDIT))}),
                ShippedRoleKey.PRODUCT_LEAD: frozenset(),
                ShippedRoleKey.VIEWER: frozenset(),
            }
        )
