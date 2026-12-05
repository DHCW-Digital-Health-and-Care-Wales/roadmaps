"""Each seeded tenant's bilingual roadmaps, their leads and their items.

Roadmaps from `STY-116` (S3, D5), leads from `STY-127` (S4) and items from `STY-136` (S2).

DHCW's cover published and unpublished roadmaps, each family and none, Welsh beside
English and English alone, and each optional field present and absent; Cwm Aur's are
fewer, with names of their own. Each tenant has one roadmap a member retires, and DHCW
one a Product Lead then saves, to whom its admin assigned it first (ADR-019). A roadmap
names its family and category by English name, from the tenant's lists
(`tools/seed/lists.py`), and its items' tags by English name and organisations by code.

An item's position is its place among the items of its placement, in the order given;
its details are canonical hyphen-per-level outlines (`ROADMAP_ITEM_DETAILS_PATTERN`).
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
class RoadmapItemSpec:
    """An item, keyed within its roadmap for its deterministic id, with links in written order."""

    key: str
    placement: str
    title: Bilingual
    description: Bilingual | None = None
    expected_outcome: Bilingual | None = None
    phase: Bilingual | None = None
    details: Bilingual | None = None
    tags: tuple[str, ...] = ()
    organisations: tuple[str, ...] = ()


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
    items: tuple[RoadmapItemSpec, ...] = ()


@dataclass(frozen=True, kw_only=True)
class RoadmapItemUpdate:
    """A save's change to one of the roadmap's items, by key: its phase and expected outcome."""

    key: str
    phase: Bilingual
    expected_outcome: Bilingual


@dataclass(frozen=True, kw_only=True)
class RoadmapSave:
    """A follow-on save by a persona: status label, last updated date and item changes.

    Added items follow the roadmap's items in each placement.
    """

    slug: str
    persona_key: str
    status_label: Bilingual
    last_updated: date
    updated_items: tuple[RoadmapItemUpdate, ...] = ()
    added_items: tuple[RoadmapItemSpec, ...] = ()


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


# The NHS Wales App's items span every placement, two of them now. Their details hold an
# outline whose Welsh matches its English, one whose Welsh has fewer lines, and one in
# English alone; their tags are written out of alphabetical order (`STY-136` S2).
NHS_WALES_APP_ITEMS: Final[tuple[RoadmapItemSpec, ...]] = (
    RoadmapItemSpec(
        key="repeat-prescriptions",
        placement="recently-delivered",
        title=Bilingual("Order repeat prescriptions", "Archebu presgripsiynau amlroddadwy"),
        description=Bilingual(
            "Order your repeat medicines from your GP practice in the app.",
            "Archebwch eich meddyginiaethau amlroddadwy gan eich practis meddyg teulu yn yr ap.",
        ),
        phase=Bilingual("Live", "Byw"),
        expected_outcome=Bilingual(
            "Fewer phone calls to practices for routine medicines.",
            "Llai o alwadau ffôn i bractisau am feddyginiaethau arferol.",
        ),
        tags=("Patient safety", "Accessibility"),
        organisations=("National",),
    ),
    RoadmapItemSpec(
        key="book-gp-appointments",
        placement="now",
        title=Bilingual("Book GP appointments", "Trefnu apwyntiadau meddyg teulu"),
        description=Bilingual(
            "See and book the appointments your practice offers online.",
            "Gweld a threfnu'r apwyntiadau y mae eich practis yn eu cynnig ar-lein.",
        ),
        phase=Bilingual("Beta", "Beta"),
        details=Bilingual(
            "Choose a time that suits you\n"
            "- See free appointments at your practice\n"
            "-- Morning and evening slots\n"
            "- Cancel or change a booking\n"
            "Reminders before your appointment",
            "Dewiswch amser sy'n addas i chi\n"
            "- Gweld apwyntiadau rhydd yn eich practis\n"
            "-- Slotiau bore a min nos\n"
            "- Canslo neu newid apwyntiad\n"
            "Nodiadau atgoffa cyn eich apwyntiad",
        ),
        tags=("Welsh language", "Data sharing", "Accessibility"),
        organisations=("CAVUHB", "SBUHB", "BCUHB"),
    ),
    RoadmapItemSpec(
        key="test-results",
        placement="now",
        title=Bilingual("Test results in the app", "Canlyniadau profion yn yr ap"),
        description=Bilingual(
            "See your blood test, scan and X-ray results in the app as soon as your "
            "clinician releases them. Each result comes with a plain-language explanation "
            "and a note from the clinician who asked for the test, so you know what it "
            "means for you and what happens next. Results that need a conversation, such "
            "as a new diagnosis, are held back until you have spoken to your clinician, "
            "and you can choose to be told by text message when a new result arrives.",
            "Gwelwch ganlyniadau eich profion gwaed, sganiau a phelydrau-X yn yr ap cyn "
            "gynted ag y bydd eich clinigydd yn eu rhyddhau. Daw esboniad mewn iaith glir "
            "gyda phob canlyniad, a nodyn gan y clinigydd a ofynnodd am y prawf, fel eich "
            "bod yn gwybod beth mae'n ei olygu i chi a beth sy'n digwydd nesaf. Caiff "
            "canlyniadau sydd angen sgwrs, fel diagnosis newydd, eu dal yn ôl nes i chi "
            "siarad â'ch clinigydd, a gallwch ddewis cael neges destun pan fydd canlyniad "
            "newydd yn cyrraedd.",
        ),
        phase=Bilingual("Alpha", "Alffa"),
        details=Bilingual(
            "Results arrive as soon as they are ready\n"
            "- Blood tests first\n"
            "-- Then scans and X-rays\n"
            "- A clinician's note with each result",
            "Canlyniadau'n cyrraedd cyn gynted ag y byddant yn barod\n"
            "- Profion gwaed, sganiau a phelydrau-X\n"
            "- Nodyn gan glinigydd gyda phob canlyniad",
        ),
        tags=("Patient safety", "Data sharing"),
        organisations=("National", "PHW"),
    ),
    RoadmapItemSpec(
        key="proxy-access",
        placement="next",
        title=Bilingual("Proxy access for carers", "Mynediad dirprwy i ofalwyr"),
        description=Bilingual(
            "Let a carer manage appointments and prescriptions for someone they look after.",
            "Gadael i ofalwr reoli apwyntiadau a phresgripsiynau ar ran rhywun y mae'n "
            "gofalu amdano.",
        ),
        details=Bilingual(
            "Consent recorded by the practice\n- Reviewed every year\nAccess ends when consent does"
        ),
        tags=("Cyber security",),
        organisations=("National",),
    ),
    RoadmapItemSpec(
        key="hospital-letters",
        placement="later",
        title=Bilingual("Hospital appointment letters", "Llythyrau apwyntiadau ysbyty"),
        description=Bilingual(
            "Read letters about hospital appointments in the app instead of on paper.",
            "Darllen llythyrau am apwyntiadau ysbyty yn yr ap yn lle ar bapur.",
        ),
        organisations=("ABUHB", "HDUHB"),
    ),
    RoadmapItemSpec(
        key="wearable-data",
        placement="later",
        title=Bilingual("Share data from wearable devices"),
    ),
    RoadmapItemSpec(
        key="nhs-login",
        placement="delivered-this-year",
        title=Bilingual(
            "Sign in with your fingerprint or face", "Mewngofnodi gyda'ch ôl bys neu'ch wyneb"
        ),
        phase=Bilingual("Live", "Byw"),
        expected_outcome=Bilingual(
            "One secure sign-in for every NHS Wales service.",
            "Un ffordd ddiogel o fewngofnodi i bob gwasanaeth GIG Cymru.",
        ),
        tags=("Cyber security", "Accessibility"),
        organisations=("National", "DHCW"),
    ),
    RoadmapItemSpec(
        key="video-consultations",
        placement="not-doing",
        title=Bilingual("Video consultations in the app", "Ymgynghoriadau fideo yn yr ap"),
        description=Bilingual(
            "Health boards already offer video consultations through their own service.",
            "Mae byrddau iechyd eisoes yn cynnig ymgynghoriadau fideo drwy eu gwasanaeth "
            "eu hunain.",
        ),
    ),
)

NURSING_CARE_RECORD_ITEMS: Final[tuple[RoadmapItemSpec, ...]] = (
    RoadmapItemSpec(
        key="electronic-observations",
        placement="now",
        title=Bilingual(
            "Electronic observations on every ward", "Arsylwadau electronig ar bob ward"
        ),
        phase=Bilingual("Rolling out", "Wrthi'n cael ei gyflwyno"),
        tags=("Patient safety",),
        organisations=("BCUHB", "CTMUHB"),
    ),
    RoadmapItemSpec(
        key="wound-assessments",
        placement="next",
        title=Bilingual("Wound care assessments", "Asesiadau gofal clwyfau"),
    ),
)

# Choose Pharmacy's save changes its one imported item and adds a second after it
# (`STY-136` S2).
CHOOSE_PHARMACY_ITEMS: Final[tuple[RoadmapItemSpec, ...]] = (
    RoadmapItemSpec(
        key="common-ailments",
        placement="now",
        title=Bilingual("Common ailments service", "Gwasanaeth anhwylderau cyffredin"),
        phase=Bilingual("Beta", "Beta"),
        expected_outcome=Bilingual(
            "Treat minor illnesses at a pharmacy without a GP appointment.",
            "Trin mân salwch mewn fferyllfa heb apwyntiad meddyg teulu.",
        ),
        organisations=("National",),
    ),
)
CHOOSE_PHARMACY_SAVED_ITEMS: Final[tuple[RoadmapItemSpec, ...]] = (
    RoadmapItemSpec(
        key="contraception",
        placement="now",
        title=Bilingual(
            "Contraception in community pharmacies", "Atal cenhedlu mewn fferyllfeydd cymunedol"
        ),
        tags=("Data sharing",),
        organisations=("ABUHB",),
    ),
)

WELSH_PAS_ITEMS: Final[tuple[RoadmapItemSpec, ...]] = (
    RoadmapItemSpec(
        key="single-patient-index",
        placement="delivered-this-year",
        title=Bilingual("One patient index for Wales", "Un mynegai cleifion i Gymru"),
        organisations=("National",),
    ),
)

# Cwm Aur's items link its own tags and organisations, never DHCW's.
DISTRICT_NURSING_ITEMS: Final[tuple[RoadmapItemSpec, ...]] = (
    RoadmapItemSpec(
        key="offline-visit-notes",
        placement="recently-delivered",
        title=Bilingual(
            "Visit notes that work offline", "Nodiadau ymweliad sy'n gweithio all-lein"
        ),
        phase=Bilingual("Live", "Byw"),
        organisations=("HDUHB",),
    ),
    RoadmapItemSpec(
        key="caseload-board",
        placement="now",
        title=Bilingual("Digital caseload board", "Bwrdd llwyth achosion digidol"),
        details=Bilingual(
            "Every patient on one board\n- Sorted by visit time\n-- Urgent visits first",
            "Pob claf ar un bwrdd\n"
            "- Wedi'u trefnu yn ôl amser ymweld\n"
            "-- Ymweliadau brys yn gyntaf",
        ),
        tags=("Welsh language", "Patient safety"),
        organisations=("HDUHB", "PTHB"),
    ),
    RoadmapItemSpec(
        key="mobile-working",
        placement="next",
        title=Bilingual("Mobile working for district nurses", "Gweithio symudol i nyrsys ardal"),
        organisations=("National",),
    ),
)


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
                items=NHS_WALES_APP_ITEMS,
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
                items=NURSING_CARE_RECORD_ITEMS,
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
                items=CHOOSE_PHARMACY_ITEMS,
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
                items=WELSH_PAS_ITEMS,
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
                updated_items=(
                    RoadmapItemUpdate(
                        key="common-ailments",
                        phase=Bilingual("Live", "Byw"),
                        expected_outcome=Bilingual(
                            "Treat minor illnesses at any pharmacy in Wales without a GP "
                            "appointment.",
                            "Trin mân salwch mewn unrhyw fferyllfa yng Nghymru heb apwyntiad "
                            "meddyg teulu.",
                        ),
                    ),
                ),
                added_items=CHOOSE_PHARMACY_SAVED_ITEMS,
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
                items=DISTRICT_NURSING_ITEMS,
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
