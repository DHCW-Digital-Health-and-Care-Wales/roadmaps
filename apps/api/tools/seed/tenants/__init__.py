"""Per-tenant seeded roadmap worlds indexed by tenant slug."""

from typing import Final

from tools.seed.personas import CWM_AUR_SLUG, DHCW_SLUG, GLAN_MOR_SLUG
from tools.seed.roadmaps import TenantRoadmapsSpec
from tools.seed.tenants.cwm_aur import CWM_AUR_ROADMAPS
from tools.seed.tenants.dhcw import DHCW_ROADMAPS
from tools.seed.tenants.glan_mor import GLAN_MOR_ROADMAPS

TENANT_ROADMAPS: Final[dict[str, TenantRoadmapsSpec]] = {
    DHCW_SLUG: DHCW_ROADMAPS,
    CWM_AUR_SLUG: CWM_AUR_ROADMAPS,
    GLAN_MOR_SLUG: GLAN_MOR_ROADMAPS,
}

__all__ = ["CWM_AUR_ROADMAPS", "DHCW_ROADMAPS", "GLAN_MOR_ROADMAPS", "TENANT_ROADMAPS"]
