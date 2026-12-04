"""Each seeded tenant's bilingual roadmaps (`STY-116` S3, D5) and their leads (`STY-127` S4).

DHCW's cover published and unpublished roadmaps, each family and none, Welsh beside
English and English alone, and each optional field present and absent; Cwm Aur's are
fewer, with names of their own. Each tenant has one roadmap a member retires, and DHCW
one a Product Lead then saves, to whom its admin assigned it first (ADR-019). A roadmap
names its family and category by English name, from the tenant's lists
(`tools/seed/lists.py`).
"""

from dataclasses import dataclass
from datetime import date
from typing import Final

from tools.seed.personas import CWM_AUR_SLUG, DHCW_SLUG


@dataclass(frozen=True)
class Bilingual:
    en: str
    cy: str | None = None


@dataclass(frozen=True, kw_only=True)
class RoadmapSpec:
    slug: str
    short_name: str
    title: Bilingual
    published: bool = False
    family: str | None = None
    category: str | None = None
    status_label: Bilingual | None = None
    product_lead: str | None = None
    last_updated: date | None = None
    vision: Bilingual | None = None
    service_description: Bilingual | None = None


@dataclass(frozen=True)
class RoadmapSave:
    """A follow-on save by a persona, setting the status label and last updated date."""

    slug: str
    persona_key: str
    status_label: Bilingual
    last_updated: date


@dataclass(frozen=True)
class RoadmapAssignmentSpec:
    """A persona assigned to lead a roadmap, the assignment later ended when `ended`."""

    slug: str
    persona_key: str
    ended: bool = False


@dataclass(frozen=True)
class TenantRoadmapsSpec:
    roadmaps: tuple[RoadmapSpec, ...]
    retired_slug: str
    retired_by: str
    # The admin who assigns the leads, before any save.
    assigned_by: str
    assignments: tuple[RoadmapAssignmentSpec, ...]
    saves: tuple[RoadmapSave, ...] = ()


TENANT_ROADMAPS: Final[dict[str, TenantRoadmapsSpec]] = {
    DHCW_SLUG: TenantRoadmapsSpec(
        roadmaps=(
            RoadmapSpec(
                slug="nhs-wales-app",
                short_name="NHS Wales App",
                title=Bilingual("NHS Wales App", "Ap GIG Cymru"),
                published=True,
                family="Digital Services for the Public",
                category="Public Health & Apps",
                status_label=Bilingual("Live", "Byw"),
                product_lead="Ffion Morgan",
                last_updated=date(2024, 12, 2),
                vision=Bilingual(
                    "Everyone in Wales can manage their health from their phone.",
                    "Gall pawb yng Nghymru reoli eu hiechyd o'u ffôn.",
                ),
                service_description=Bilingual(
                    "The national app for booking, prescriptions and records.",
                    "Yr ap cenedlaethol ar gyfer apwyntiadau, presgripsiynau a chofnodion.",
                ),
            ),
            RoadmapSpec(
                slug="welsh-nursing-care-record",
                short_name="Nursing Care Record",
                title=Bilingual("Welsh Nursing Care Record", "Cofnod Gofal Nyrsio Cymru"),
                published=True,
                family="Single Record",
                category="Hospital & Specialist Care",
                status_label=Bilingual("Rolling out", "Wrthi'n cael ei gyflwyno"),
                product_lead="Owain Davies",
                vision=Bilingual("One nursing record for every ward in Wales."),
            ),
            RoadmapSpec(
                slug="welsh-clinical-portal",
                short_name="Clinical Portal",
                title=Bilingual("Welsh Clinical Portal"),
                published=True,
                family="Single Record",
                category="GP & Community Services",
            ),
            RoadmapSpec(
                slug="choose-pharmacy",
                short_name="Choose Pharmacy",
                title=Bilingual("Choose Pharmacy", "Dewis Fferyllfa"),
                family="Medicines & Diagnostics",
                category="GP & Community Services",
                last_updated=date(2024, 11, 18),
            ),
            RoadmapSpec(
                slug="laboratory-information-network",
                short_name="LINC",
                title=Bilingual("Laboratory Information Network", "Rhwydwaith Gwybodaeth Labordai"),
                published=True,
                family="Medicines & Diagnostics",
                category="Tests, Scans & Results",
                service_description=Bilingual("Results from every laboratory in Wales."),
            ),
            RoadmapSpec(
                slug="national-data-resource",
                short_name="Data Resource",
                title=Bilingual("National Data Resource"),
            ),
            RoadmapSpec(
                slug="welsh-patient-administration",
                short_name="Welsh PAS",
                title=Bilingual(
                    "Welsh Patient Administration System", "System Gweinyddu Cleifion Cymru"
                ),
                published=True,
                family="Single Record",
                category="National Systems & Data",
            ),
        ),
        retired_slug="welsh-patient-administration",
        retired_by="dhcw_admin_primary",
        assigned_by="dhcw_admin_primary",
        # Lowri leads only the roadmaps she is assigned; Nia co-leads one and has left
        # another.
        assignments=(
            RoadmapAssignmentSpec(slug="choose-pharmacy", persona_key="dhcw_product_lead"),
            RoadmapAssignmentSpec(slug="nhs-wales-app", persona_key="dhcw_product_lead"),
            RoadmapAssignmentSpec(slug="nhs-wales-app", persona_key="multi_tenant_member"),
            RoadmapAssignmentSpec(
                slug="laboratory-information-network",
                persona_key="multi_tenant_member",
                ended=True,
            ),
        ),
        saves=(
            RoadmapSave(
                slug="choose-pharmacy",
                persona_key="dhcw_product_lead",
                status_label=Bilingual("In discovery", "Yn y cyfnod darganfod"),
                last_updated=date(2025, 1, 14),
            ),
        ),
    ),
    CWM_AUR_SLUG: TenantRoadmapsSpec(
        roadmaps=(
            RoadmapSpec(
                slug="district-nursing",
                short_name="District Nursing",
                title=Bilingual("District Nursing", "Nyrsio Ardal"),
                published=True,
                family="Community Care",
                category="GP & Community Services",
                product_lead="Siân Hughes",
            ),
            RoadmapSpec(
                slug="theatre-scheduling",
                short_name="Theatres",
                title=Bilingual("Theatre Scheduling"),
                family="Hospital Systems",
                category="Hospital & Specialist Care",
            ),
            RoadmapSpec(
                slug="community-mental-health",
                short_name="Mental Health",
                title=Bilingual("Community Mental Health", "Iechyd Meddwl Cymunedol"),
                published=True,
            ),
            RoadmapSpec(
                slug="paper-referrals",
                short_name="Referrals",
                title=Bilingual("Paper Referrals"),
                family="Community Care",
            ),
        ),
        retired_slug="paper-referrals",
        retired_by="cwm_aur_admin",
        assigned_by="cwm_aur_admin",
        assignments=(
            RoadmapAssignmentSpec(slug="district-nursing", persona_key="cwm_aur_product_lead"),
        ),
    ),
}
