"""Cwm Aur Health Board seeded roadmaps, timelines, assignments and private scratches.

Preserves `Hospital Systems` and `Hospital & Specialist Care` choices, retired
`paper-referrals`, and unassigned `cwm_aur_co_lead` (`Dafydd Owen`) used by the
full-stack E2E suite while expanding Cwm Aur into a rich regional health board tenant.
"""

from datetime import date
from typing import Final

from tools.seed.roadmaps import (
    Bilingual,
    PublishEvent,
    RetireEvent,
    RoadmapAssignmentSpec,
    RoadmapItemEdit,
    RoadmapItemSpec,
    RoadmapMetadataEdit,
    RoadmapScratchSpec,
    RoadmapSpec,
    SaveEvent,
    ScratchItemEditSpec,
    ScratchNewItemSpec,
    ScratchRoadmapEditSpec,
    TenantRoadmapsSpec,
    UnpublishEvent,
)

_DISTRICT_NURSING_ITEMS: Final[tuple[RoadmapItemSpec, ...]] = (
    RoadmapItemSpec(
        key="offline-visit-notes",
        placement="recently-delivered",
        title=Bilingual(
            "Visit notes that work offline", "Nodiadau ymweliad sy'n gweithio all-lein"
        ),
        phase=Bilingual("Live", "Byw"),
        tags=("Rural access", "Paperless"),
        organisations=("CA-COMM", "HDUHB"),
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
        organisations=("CA-COMM", "HDUHB", "PTHB"),
    ),
    RoadmapItemSpec(
        key="mobile-working",
        placement="next",
        title=Bilingual("Mobile working for district nurses", "Gweithio symudol i nyrsys ardal"),
        tags=("Rural access",),
        organisations=("National",),
    ),
    RoadmapItemSpec(
        key="wound-photo-capture",
        placement="next",
        title=Bilingual("Encrypted wound photography", "Ffotograffiaeth clwyfau wedi'i hamgryptio"),
        description=Bilingual(
            "Attach clinical wound images directly to the community record from tablets.",
            "Atodi delweddau clwyfau clinigol yn syth at y cofnod cymunedol o dabledi.",
        ),
        tags=("Patient safety", "Paperless"),
        organisations=("CA-COMM",),
    ),
    RoadmapItemSpec(
        key="mileage-sync",
        placement="later",
        title=Bilingual("Route optimisation for rural rounds"),
        tags=("Rural access",),
        organisations=("CA-COMM", "PTHB"),
    ),
    RoadmapItemSpec(
        key="lone-worker-alerts",
        placement="delivered-this-year",
        title=Bilingual("Lone-worker check-in integration", "Integreiddio gwirio gweithiwr unigol"),
        phase=Bilingual("Live", "Byw"),
        tags=("Patient safety",),
        organisations=("CA-COMM",),
    ),
)

_VIRTUAL_WARDS_ITEMS: Final[tuple[RoadmapItemSpec, ...]] = (
    RoadmapItemSpec(
        key="oximetry-kits",
        placement="recently-delivered",
        title=Bilingual("Home pulse-oximetry onboarding", "Ymsefydlu ocsimetreg cartref"),
        phase=Bilingual("Live", "Byw"),
        tags=("Patient safety", "Rural access"),
        organisations=("CA-COMM", "CA-ACUTE"),
    ),
    RoadmapItemSpec(
        key="respiratory-dashboard",
        placement="now",
        title=Bilingual(
            "Remote respiratory deterioration alerts", "Rhybuddion dirywiad anadlol o bell"
        ),
        description=Bilingual(
            "Surface automated NEWS2 threshold alerts from home monitors to the hub nurse.",
            "Dangos rhybuddion NEWS2 awtomatig o fonitorau cartref i nyrs y hyb.",
        ),
        phase=Bilingual("Beta", "Beta"),
        expected_outcome=Bilingual(
            "Earlier intervention at home and fewer unplanned acute readmissions.",
            "Ymyrraeth gynharach gartref a llai o aildderbyniadau brys.",
        ),
        tags=("Patient safety", "Bed flow"),
        organisations=("CA-ACUTE", "CA-COMM"),
    ),
    RoadmapItemSpec(
        key="carer-observations",
        placement="now",
        title=Bilingual("Family carer daily symptom log", "Cofnod symptomau dyddiol gofalwyr"),
        phase=Bilingual("Alpha", "Alffa"),
        tags=("Carer support", "Welsh language"),
        organisations=("CA-COMM",),
    ),
    RoadmapItemSpec(
        key="step-down-referral",
        placement="next",
        title=Bilingual("One-click ward step-down referral", "Atgyfeiriad camu i lawr o'r ward"),
        tags=("Discharge planning", "Bed flow"),
        organisations=("CA-ACUTE", "CA-COMM"),
    ),
    RoadmapItemSpec(
        key="heart-failure-pathway",
        placement="later",
        title=Bilingual("Heart failure remote weight monitoring"),
        tags=("Patient safety",),
        organisations=("CA-ACUTE", "SBUHB"),
    ),
    RoadmapItemSpec(
        key="ambulance-treat-at-home",
        placement="later",
        title=Bilingual("Paramedic direct virtual-ward admission"),
        tags=("Bed flow", "Rural access"),
        organisations=("WAST", "CA-COMM"),
    ),
    RoadmapItemSpec(
        key="kit-return-tracking",
        placement="delivered-this-year",
        title=Bilingual("Loaned monitor asset tracking", "Olrhain offer monitro ar fenthyg"),
        phase=Bilingual("Live", "Byw"),
        tags=("Paperless",),
        organisations=("CA-COMM",),
    ),
    RoadmapItemSpec(
        key="consumer-smartwatch",
        placement="not-doing",
        title=Bilingual("Unvalidated consumer smartwatch ingestion"),
    ),
)

_THEATRE_SCHEDULING_ITEMS: Final[tuple[RoadmapItemSpec, ...]] = (
    RoadmapItemSpec(
        key="session-utilisation",
        placement="recently-delivered",
        title=Bilingual("Live theatre utilisation dashboard"),
        phase=Bilingual("Live", "Byw"),
        tags=("Bed flow",),
        organisations=("CA-ACUTE",),
    ),
    RoadmapItemSpec(
        key="pre-op-readiness",
        placement="now",
        title=Bilingual("Pre-operative assessment readiness flags"),
        description=Bilingual(
            "Highlight incomplete anaesthetic clearances seven days before planned surgery."
        ),
        phase=Bilingual("Beta", "Beta"),
        tags=("Patient safety", "Paperless"),
        organisations=("CA-ACUTE",),
    ),
    RoadmapItemSpec(
        key="trauma-list-board",
        placement="now",
        title=Bilingual("Shared emergency trauma list board"),
        phase=Bilingual("Alpha", "Alffa"),
        tags=("Patient safety", "Bed flow"),
        organisations=("CA-ACUTE", "HDUHB"),
    ),
    RoadmapItemSpec(
        key="implant-scanning",
        placement="next",
        title=Bilingual("Surgical implant barcode scan-for-safety"),
        tags=("Patient safety",),
        organisations=("CA-ACUTE",),
    ),
    RoadmapItemSpec(
        key="recovery-bed-handoff",
        placement="later",
        title=Bilingual("Automated recovery-to-ward bed requests"),
        tags=("Bed flow",),
        organisations=("CA-ACUTE",),
    ),
)

_WARD_BED_ITEMS: Final[tuple[RoadmapItemSpec, ...]] = (
    RoadmapItemSpec(
        key="live-bed-state",
        placement="recently-delivered",
        title=Bilingual(
            "Real-time hospital bed-state board", "Bwrdd gwelyau ysbyty mewn amser real"
        ),
        phase=Bilingual("Live", "Byw"),
        tags=("Bed flow",),
        organisations=("CA-ACUTE",),
    ),
    RoadmapItemSpec(
        key="expected-discharge",
        placement="now",
        title=Bilingual(
            "Expected discharge date and criteria", "Dyddiad a meini prawf rhyddhau disgwyliedig"
        ),
        description=Bilingual(
            "Track medical, therapy and social-care actions needed before a patient goes home.",
            "Olrhain camau meddygol, therapi a gofal cymdeithasol cyn i glaf fynd adref.",
        ),
        phase=Bilingual("Rolling out", "Wrthi'n cael ei gyflwyno"),
        tags=("Discharge planning", "Bed flow"),
        organisations=("CA-ACUTE", "CA-COMM"),
    ),
    RoadmapItemSpec(
        key="infection-isolation",
        placement="now",
        title=Bilingual(
            "Side-room isolation priority queue", "Ciw blaenoriaeth ystafelloedd unigol"
        ),
        phase=Bilingual("Beta", "Beta"),
        tags=("Patient safety", "Bed flow"),
        organisations=("CA-ACUTE",),
    ),
    RoadmapItemSpec(
        key="portering-dispatch",
        placement="next",
        title=Bilingual("Mobile portering and bed-turnaround alerts", "Rhybuddion paratoi gwelyau"),
        tags=("Bed flow", "Paperless"),
        organisations=("CA-ACUTE",),
    ),
    RoadmapItemSpec(
        key="discharge-lounge",
        placement="next",
        title=Bilingual("Discharge lounge transport tracker", "Olrhain cludiant lolfa ryddhau"),
        tags=("Discharge planning",),
        organisations=("CA-ACUTE", "WAST"),
    ),
    RoadmapItemSpec(
        key="weekend-forecast",
        placement="later",
        title=Bilingual("72-hour bed demand forecast"),
        tags=("Bed flow",),
        organisations=("CA-ACUTE", "SBUHB"),
    ),
    RoadmapItemSpec(
        key="electronic-whiteboards",
        placement="delivered-this-year",
        title=Bilingual("Touchscreen ward journey boards", "Byrddau taith ward sgrin gyffwrdd"),
        phase=Bilingual("Live", "Byw"),
        tags=("Paperless", "Bed flow"),
        organisations=("CA-ACUTE",),
    ),
    RoadmapItemSpec(
        key="catering-ordering",
        placement="not-doing",
        title=Bilingual("Patient meal ordering inside bed board"),
    ),
)

_MENTAL_HEALTH_ITEMS: Final[tuple[RoadmapItemSpec, ...]] = (
    RoadmapItemSpec(
        key="care-treatment-plans",
        placement="recently-delivered",
        title=Bilingual(
            "Digital Care and Treatment Plans", "Cynlluniau Gofal a Thriniaeth Digidol"
        ),
        phase=Bilingual("Live", "Byw"),
        tags=("Welsh language", "Paperless"),
        organisations=("CA-MH",),
    ),
    RoadmapItemSpec(
        key="recovery-goals",
        placement="now",
        title=Bilingual("Co-produced recovery goal tracker", "Olrhain nodau adferiad ar y cyd"),
        description=Bilingual(
            "Let service users and care coordinators review personal wellbeing goals together.",
            "Gadael i ddefnyddwyr gwasanaeth a chydlynwyr adolygu nodau llesiant gyda'i gilydd.",
        ),
        phase=Bilingual("Beta", "Beta"),
        tags=("Welsh language", "Carer support"),
        organisations=("CA-MH", "CA-COMM"),
    ),
    RoadmapItemSpec(
        key="depot-reminders",
        placement="now",
        title=Bilingual("Depot clinic attendance alerts", "Rhybuddion presenoldeb clinig depot"),
        phase=Bilingual("Alpha", "Alffa"),
        tags=("Patient safety",),
        organisations=("CA-MH",),
    ),
    RoadmapItemSpec(
        key="camhs-transition",
        placement="next",
        title=Bilingual(
            "CAMHS to adult service handover pack", "Pecyn trosglwyddo CAMHS i oedolion"
        ),
        tags=("Patient safety", "Carer support"),
        organisations=("CA-MH",),
    ),
    RoadmapItemSpec(
        key="group-therapy-booking",
        placement="later",
        title=Bilingual("Self-booking for wellbeing workshops"),
        tags=("Rural access", "Welsh language"),
        organisations=("CA-MH", "CA-COMM"),
    ),
    RoadmapItemSpec(
        key="welsh-active-offer",
        placement="delivered-this-year",
        title=Bilingual("Active Offer Welsh language flag", "Baner Cynnig Rhagweithiol Cymraeg"),
        phase=Bilingual("Live", "Byw"),
        tags=("Welsh language",),
        organisations=("CA-MH",),
    ),
)

_CRISIS_PORTAL_ITEMS: Final[tuple[RoadmapItemSpec, ...]] = (
    RoadmapItemSpec(
        key="street-triage-notes",
        placement="now",
        title=Bilingual("Joint street-triage assessment form", "Ffurflen asesu brysbennu stryd"),
        phase=Bilingual("Alpha", "Alffa"),
        tags=("Patient safety", "Paperless"),
        organisations=("CA-MH", "WAST"),
    ),
    RoadmapItemSpec(
        key="safety-plan-share",
        placement="now",
        title=Bilingual(
            "Shareable personal safety plan", "Cynllun diogelwch personol y gellir ei rannu"
        ),
        tags=("Patient safety", "Carer support", "Welsh language"),
        organisations=("CA-MH",),
    ),
    RoadmapItemSpec(
        key="crisis-bed-availability",
        placement="next",
        title=Bilingual("Crisis sanctuary bed availability", "Argaeledd gwelyau noddfa argyfwng"),
        tags=("Bed flow", "Rural access"),
        organisations=("CA-MH", "CA-COMM"),
    ),
    RoadmapItemSpec(
        key="follow-up-48h",
        placement="later",
        title=Bilingual("Automated 48-hour post-crisis check-in"),
        tags=("Patient safety",),
        organisations=("CA-MH",),
    ),
)

_PIFU_ITEMS: Final[tuple[RoadmapItemSpec, ...]] = (
    RoadmapItemSpec(
        key="dermatology-pifu",
        placement="recently-delivered",
        title=Bilingual("Dermatology self-requested follow-ups", "Dilyniannau dermatoleg ar gais"),
        phase=Bilingual("Live", "Byw"),
        tags=("Paperless",),
        organisations=("CA-ACUTE",),
    ),
    RoadmapItemSpec(
        key="flare-up-triage",
        placement="now",
        title=Bilingual("Rheumatology flare-up symptom triage", "Brysbennu symptomau rhiwmatoleg"),
        description=Bilingual(
            "Let patients request an urgent specialist slot when symptoms worsen.",
            "Gadael i gleifion ofyn am slot arbenigol brys pan fydd symptomau'n gwaethygu.",
        ),
        phase=Bilingual("Beta", "Beta"),
        tags=("Patient safety", "Welsh language"),
        organisations=("CA-ACUTE", "HDUHB"),
    ),
    RoadmapItemSpec(
        key="safety-net-expiry",
        placement="next",
        title=Bilingual("Automated PIFU safety-net reminders", "Rhybuddion rhwyd ddiogelwch PIFU"),
        tags=("Patient safety",),
        organisations=("CA-ACUTE",),
    ),
    RoadmapItemSpec(
        key="carer-proxy-request",
        placement="later",
        title=Bilingual("Carer-submitted follow-up requests"),
        tags=("Carer support",),
        organisations=("CA-ACUTE", "CA-COMM"),
    ),
    RoadmapItemSpec(
        key="ent-pathway",
        placement="delivered-this-year",
        title=Bilingual(
            "ENT post-surgery check-in pathway", "Llwybr gwirio ENT ar ôl llawdriniaeth"
        ),
        phase=Bilingual("Live", "Byw"),
        tags=("Discharge planning",),
        organisations=("CA-ACUTE",),
    ),
)


CWM_AUR_ROADMAPS: Final = TenantRoadmapsSpec(
    roadmaps=(
        # 1. Published & up-to-date (3 snapshots, 2 publications).
        RoadmapSpec(
            slug="district-nursing",
            short_name="District Nursing",
            title=Bilingual("District Nursing", "Nyrsio Ardal"),
            family="Community Care",
            category="GP & Community Services",
            status_label=Bilingual("Live", "Byw"),
            product_lead="Siân Hughes",
            last_updated=date(2024, 10, 20),
            vision=Bilingual(
                "Community nurses spend more time with patients and less time on paperwork.",
                "Nyrsys cymunedol yn treulio mwy o amser gyda chleifion a llai ar waith papur.",
            ),
            items=_DISTRICT_NURSING_ITEMS,
            events=(
                PublishEvent(
                    persona_key="cwm_aur_product_lead",
                    note="Published autumn District Nursing roadmap",
                ),
                SaveEvent(
                    persona_key="all_tenants_architect",
                    note="Added leg-ulcer pathway checklist and updated caseload board",
                    roadmap=RoadmapMetadataEdit(last_updated=date(2024, 12, 12)),
                    added_items=(
                        RoadmapItemSpec(
                            key="leg-ulcer-checklist",
                            placement="now",
                            title=Bilingual(
                                "Standardised leg-ulcer assessment",
                                "Asesiad wlser coes safonol",
                            ),
                            phase=Bilingual("Beta", "Beta"),
                            tags=("Patient safety", "Paperless"),
                            organisations=("CA-COMM",),
                        ),
                    ),
                ),
                PublishEvent(
                    persona_key="cwm_aur_product_lead",
                    note="Published December District Nursing update",
                ),
            ),
        ),
        # 2. Published with unpublished shared-draft changes + Carys's private scratch.
        RoadmapSpec(
            slug="virtual-wards",
            short_name="Virtual Wards",
            title=Bilingual(
                "Virtual Wards & Home Monitoring", "Wardiau Rhithwir a Monitro Gartref"
            ),
            family="Community Care",
            category="Preventative & Local Care",
            status_label=Bilingual("Beta", "Beta"),
            product_lead="Cwm Aur Community Transformation",
            last_updated=date(2024, 11, 8),
            items=_VIRTUAL_WARDS_ITEMS,
            events=(
                PublishEvent(
                    persona_key="cwm_aur_product_lead",
                    note="Published initial Virtual Wards roadmap",
                ),
                SaveEvent(
                    persona_key="cwm_aur_product_lead",
                    note="Promoted step-down referrals into Now for winter capacity",
                    roadmap=RoadmapMetadataEdit(last_updated=date(2024, 12, 18)),
                    updated_items=(
                        RoadmapItemEdit(
                            key="step-down-referral",
                            placement="now",
                            phase=Bilingual("Beta", "Beta"),
                        ),
                    ),
                ),
                SaveEvent(
                    persona_key="multi_tenant_member",
                    note="Added frail-elderly falls sensor discovery note",
                    roadmap=RoadmapMetadataEdit(last_updated=date(2025, 1, 9)),
                    added_items=(
                        RoadmapItemSpec(
                            key="falls-sensor-pilot",
                            placement="later",
                            title=Bilingual(
                                "Home falls sensor integration pilot",
                                "Peilot integreiddio synwyryddion cwympo",
                            ),
                            tags=("Patient safety", "Rural access"),
                            organisations=("CA-COMM", "PTHB"),
                        ),
                    ),
                ),
            ),
        ),
        # 3. Previously published, now unpublished; ended assignment for Carys.
        RoadmapSpec(
            slug="theatre-scheduling",
            short_name="Theatres",
            title=Bilingual("Theatre Scheduling"),
            family="Hospital Systems",
            category="Hospital & Specialist Care",
            status_label=Bilingual("Beta", "Beta"),
            last_updated=date(2024, 11, 14),
            items=_THEATRE_SCHEDULING_ITEMS,
            events=(
                PublishEvent(
                    persona_key="cwm_aur_product_lead_acute",
                    note="Published autumn Theatre Scheduling plan",
                ),
                SaveEvent(
                    persona_key="cwm_aur_product_lead_acute",
                    note="Added day-case cancellation list tracking",
                    roadmap=RoadmapMetadataEdit(last_updated=date(2024, 12, 14)),
                    added_items=(
                        RoadmapItemSpec(
                            key="day-case-backfill",
                            placement="next",
                            title=Bilingual("Day-case short-notice surgical backfill"),
                            tags=("Bed flow",),
                            organisations=("CA-ACUTE",),
                        ),
                    ),
                ),
                UnpublishEvent(
                    persona_key="cwm_aur_admin",
                    note="Unpublished while theatre estates timetable is refreshed",
                ),
            ),
        ),
        # 4. Published with unpublished shared-draft changes (4 snapshots, 2 publications).
        RoadmapSpec(
            slug="ward-bed-management",
            short_name="Ward Beds",
            title=Bilingual("Ward Bed Management", "Rheoli Gwelyau Ward"),
            family="Hospital Systems",
            category="Urgent & Emergency Care",
            status_label=Bilingual("Live", "Byw"),
            product_lead="Acute Flow team",
            last_updated=date(2024, 10, 30),
            items=_WARD_BED_ITEMS,
            events=(
                PublishEvent(
                    persona_key="cwm_aur_product_lead_acute",
                    note="Published October Ward Bed Management release",
                ),
                SaveEvent(
                    persona_key="cwm_aur_product_lead_acute",
                    note="Moved portering dispatch into Now",
                    roadmap=RoadmapMetadataEdit(last_updated=date(2024, 12, 1)),
                    updated_items=(
                        RoadmapItemEdit(
                            key="portering-dispatch",
                            placement="now",
                            phase=Bilingual("Beta", "Beta"),
                        ),
                    ),
                ),
                PublishEvent(
                    persona_key="cwm_aur_admin",
                    note="Published December acute flow update",
                ),
                SaveEvent(
                    persona_key="cwm_aur_product_lead_acute",
                    note="Drafted bed-cleaning SLA alerts for Q1",
                    roadmap=RoadmapMetadataEdit(last_updated=date(2025, 1, 11)),
                    added_items=(
                        RoadmapItemSpec(
                            key="cleaning-sla-alerts",
                            placement="next",
                            title=Bilingual(
                                "Deep-clean turnaround alerts", "Rhybuddion troi glanhau dwfn"
                            ),
                            tags=("Bed flow", "Patient safety"),
                            organisations=("CA-ACUTE",),
                        ),
                    ),
                ),
            ),
        ),
        # 5. Published & up-to-date + Megan's private scratch.
        RoadmapSpec(
            slug="community-mental-health",
            short_name="Mental Health",
            title=Bilingual("Community Mental Health", "Iechyd Meddwl Cymunedol"),
            family="Mental Health & Wellbeing",
            category="GP & Community Services",
            status_label=Bilingual("Live", "Byw"),
            product_lead="Mental Health Digital team",
            last_updated=date(2024, 11, 21),
            items=_MENTAL_HEALTH_ITEMS,
            events=(
                SaveEvent(
                    persona_key="cwm_aur_product_lead",
                    note="Added peer-support worker directory item",
                    roadmap=RoadmapMetadataEdit(last_updated=date(2024, 12, 16)),
                    added_items=(
                        RoadmapItemSpec(
                            key="peer-support-directory",
                            placement="next",
                            title=Bilingual(
                                "Local peer-support directory", "Cyfeiriadur cymorth cymheiriaid"
                            ),
                            tags=("Carer support", "Welsh language"),
                            organisations=("CA-MH", "CA-COMM"),
                        ),
                    ),
                ),
                PublishEvent(
                    persona_key="cwm_aur_product_lead_acute",
                    note="Published winter Community Mental Health roadmap",
                ),
            ),
        ),
        # 6. Never published + Catrin's private scratch, created by person.
        RoadmapSpec(
            slug="crisis-assessment-portal",
            short_name="Crisis Portal",
            title=Bilingual("Crisis Assessment Portal", "Porth Asesu Argyfwng"),
            created_by="all_tenants_architect",
            family="Mental Health & Wellbeing",
            category="Urgent & Emergency Care",
            status_label=Bilingual("Alpha", "Alffa"),
            last_updated=date(2024, 12, 22),
            items=_CRISIS_PORTAL_ITEMS,
            events=(
                SaveEvent(
                    persona_key="all_tenants_architect",
                    note="Added police liaison summary after joint workshop",
                    roadmap=RoadmapMetadataEdit(last_updated=date(2025, 1, 6)),
                    added_items=(
                        RoadmapItemSpec(
                            key="police-liaison-summary",
                            placement="next",
                            title=Bilingual(
                                "Section 136 place-of-safety handoff",
                                "Trosglwyddo man diogel Adran 136",
                            ),
                            tags=("Patient safety",),
                            organisations=("CA-MH", "WAST"),
                        ),
                    ),
                ),
            ),
        ),
        # 7. Published, rolled back to earlier snapshot, 0 assigned leads + Iwan (Admin) scratch.
        RoadmapSpec(
            slug="outpatient-follow-up",
            short_name="PIFU Follow-up",
            title=Bilingual(
                "Patient-Initiated Follow-Up", "Apwyntiadau Dilynol a Gychwynnir gan Gleifion"
            ),
            family="Scheduled & Outpatient Care",
            category="Hospital & Specialist Care",
            status_label=Bilingual("Beta", "Beta"),
            last_updated=date(2024, 11, 2),
            items=_PIFU_ITEMS,
            events=(
                PublishEvent(
                    persona_key="cwm_aur_admin",
                    snapshot_label="initial",
                    note="Published initial PIFU roadmap",
                ),
                SaveEvent(
                    persona_key="multi_tenant_member",
                    label="v2",
                    note="Added orthopaedics post-op pathway",
                    roadmap=RoadmapMetadataEdit(last_updated=date(2024, 12, 5)),
                    added_items=(
                        RoadmapItemSpec(
                            key="orthopaedics-pifu",
                            placement="now",
                            title=Bilingual(
                                "Orthopaedics joint-replacement check-in",
                                "Gwirio adnewyddu cymalau orthopedig",
                            ),
                            phase=Bilingual("Alpha", "Alffa"),
                            tags=("Discharge planning",),
                            organisations=("CA-ACUTE",),
                        ),
                    ),
                ),
                PublishEvent(
                    persona_key="multi_tenant_member",
                    note="Published v2 with orthopaedics",
                ),
                PublishEvent(
                    persona_key="cwm_aur_admin",
                    snapshot_label="initial",
                    note="Rolled back to v1 while orthopaedics clinic staffing is confirmed",
                ),
            ),
        ),
        # 8. No product family, never published, empty (0 items), 0 leads.
        RoadmapSpec(
            slug="estates-energy-reporting",
            short_name="Estates Tracker",
            title=Bilingual("Estates Sustainability Tracker"),
        ),
        # 9. Retired never published (`adding-a-roadmap.spec.ts` checks reserved `paper-referrals`).
        RoadmapSpec(
            slug="paper-referrals",
            short_name="Referrals",
            title=Bilingual("Paper Referrals"),
            family="Community Care",
            items=(
                RoadmapItemSpec(
                    key="retire-fax-inboxes",
                    placement="delivered-this-year",
                    title=Bilingual("Close legacy paper referral trays"),
                    tags=("Fax workflows",),
                    organisations=("CA-COMM",),
                ),
            ),
            events=(
                RetireEvent(
                    persona_key="cwm_aur_admin",
                    note="Retired once electronic community referrals replaced paper",
                ),
            ),
        ),
        # 10. Retired after publication.
        RoadmapSpec(
            slug="legacy-clinic-letters",
            short_name="Legacy Letters",
            title=Bilingual("Legacy Clinic Letters", "Hen Lythyrau Clinig"),
            family="Scheduled & Outpatient Care",
            items=(
                RoadmapItemSpec(
                    key="bulk-mail-room-sunset",
                    placement="delivered-this-year",
                    title=Bilingual("Decommission batch print-and-post room"),
                    tags=("Paperless",),
                    organisations=("CA-ACUTE",),
                ),
            ),
            events=(
                PublishEvent(
                    persona_key="multi_tenant_member",
                    note="Final published record before retirement",
                ),
                RetireEvent(
                    persona_key="multi_tenant_member",
                    note="Retired following move to digital appointment notifications",
                ),
            ),
        ),
    ),
    assigned_by="cwm_aur_admin",
    # `cwm_aur_co_lead` (Dafydd Owen) and `gen_cwm_aur_lead_2` hold 0 active assignments.
    assignments=(
        RoadmapAssignmentSpec(slug="district-nursing", persona_key="cwm_aur_product_lead"),
        RoadmapAssignmentSpec(slug="district-nursing", persona_key="all_tenants_architect"),
        RoadmapAssignmentSpec(slug="virtual-wards", persona_key="cwm_aur_product_lead"),
        RoadmapAssignmentSpec(
            slug="theatre-scheduling", persona_key="cwm_aur_product_lead", ended=True
        ),
        RoadmapAssignmentSpec(slug="theatre-scheduling", persona_key="cwm_aur_product_lead_acute"),
        RoadmapAssignmentSpec(slug="ward-bed-management", persona_key="cwm_aur_product_lead_acute"),
        RoadmapAssignmentSpec(slug="ward-bed-management", persona_key="gen_cwm_aur_lead_1"),
        RoadmapAssignmentSpec(slug="community-mental-health", persona_key="cwm_aur_product_lead"),
        RoadmapAssignmentSpec(
            slug="community-mental-health", persona_key="cwm_aur_product_lead_acute"
        ),
        RoadmapAssignmentSpec(slug="crisis-assessment-portal", persona_key="all_tenants_architect"),
    ),
    scratches=(
        RoadmapScratchSpec(
            slug="virtual-wards",
            persona_key="cwm_aur_product_lead",
            new_tags=("Remote monitoring",),
            item_edits=(
                ScratchItemEditSpec(
                    key="respiratory-dashboard",
                    phase="Rolling out",
                    tags=("Patient safety", "Bed flow", "Remote monitoring"),
                ),
            ),
        ),
        RoadmapScratchSpec(
            slug="community-mental-health",
            persona_key="cwm_aur_product_lead_acute",
            item_edits=(
                ScratchItemEditSpec(
                    key="depot-reminders",
                    phase="Beta",
                ),
            ),
        ),
        RoadmapScratchSpec(
            slug="crisis-assessment-portal",
            persona_key="all_tenants_architect",
            new_items=(
                ScratchNewItemSpec(
                    key="welsh-crisis-helpline",
                    placement="next",
                    title="Direct Welsh crisis helpline callback",
                    tags=("Welsh language", "Patient safety"),
                    organisations=("CA-MH",),
                ),
            ),
        ),
        RoadmapScratchSpec(
            slug="outpatient-follow-up",
            persona_key="cwm_aur_admin",
            roadmap=ScratchRoadmapEditSpec(status_label="Paused review"),
        ),
    ),
)
