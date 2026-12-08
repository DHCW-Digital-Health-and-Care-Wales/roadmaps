"""ADR-019's shipped roles are checked against the permission catalogue."""

from typing import cast

import pytest

from roadmaps_api.authz import Permission, ShippedRoleKey, validate_shipped_roles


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
