"""Glan Môr Specialist Care Trust seeded roadmaps, timelines, assignments & scratches.

Third tenant (`glan-mor`) with its own specialist oncology, genomics, diagnostics,
survivorship and clinical-trials domain, covering every roadmap state combination, multi-lead
co-ownership, independent co-lead scratches, multi-tenant users and retired list entries.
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

_SACT_ITEMS: Final[tuple[RoadmapItemSpec, ...]] = (
    RoadmapItemSpec(
        key="protocol-library",
        placement="recently-delivered",
        title=Bilingual("National SACT protocol library", "Llyfrgell protocolau SACT genedlaethol"),
        phase=Bilingual("Live", "Byw"),
        tags=("Clinical safety", "MDT coordination"),
        organisations=("GM-CANCER", "VUNHST"),
    ),
    RoadmapItemSpec(
        key="chair-scheduling",
        placement="now",
        title=Bilingual("Day-unit infusion chair scheduling", "Amserlennu cadeiriau trwythiad"),
        description=Bilingual(
            "Match chemotherapy regimen duration with nursing skill mix and pharmacy aseptic "
            "slots.",
            "Paru hyd triniaeth cemotherapi â sgiliau nyrsio a slotiau fferyllfa aseptig.",
        ),
        phase=Bilingual("Beta", "Beta"),
        expected_outcome=Bilingual(
            "Shorter patient waits in chemotherapy day units and fewer late cancellations.",
            "Arosiadau byrrach i gleifion mewn unedau dydd a llai o ganslo hwyr.",
        ),
        details=Bilingual(
            "Coordinated day-unit booking\n"
            "- Links pharmacy aseptic preparation times\n"
            "-- Flags high-cost drugs needing blood checks first\n"
            "- Alerts patients if bloods are still pending",
            "Trefnu uned dydd cydgysylltiedig\n"
            "- Yn cysylltu amseroedd paratoi aseptig y fferyllfa\n"
            "-- Yn tynnu sylw at gyffuriau sydd angen profion gwaed yn gyntaf",
        ),
        tags=("Clinical safety", "MDT coordination"),
        organisations=("GM-CANCER", "CAVUHB", "SBUHB"),
    ),
    RoadmapItemSpec(
        key="toxicity-grading",
        placement="now",
        title=Bilingual("CTCAE toxicity grading at pre-assessment", "Graddio gwenwyndra CTCAE"),
        phase=Bilingual("Beta", "Beta"),
        tags=("Clinical safety",),
        organisations=("GM-CANCER", "VUNHST"),
    ),
    RoadmapItemSpec(
        key="home-oral-chemo",
        placement="next",
        title=Bilingual("Oral chemotherapy adherence check-ins", "Gwirio cemotherapi drwy'r geg"),
        description=Bilingual(
            "Capture patient symptom scores before releasing the next home-delivered cycle.",
            "Cofnodi sgoriau symptomau claf cyn rhyddhau'r cylch nesaf i'r cartref.",
        ),
        tags=("Patient portal", "Welsh language", "Clinical safety"),
        organisations=("GM-CANCER", "National"),
    ),
    RoadmapItemSpec(
        key="dose-banding-sync",
        placement="next",
        title=Bilingual(
            "Standardised dose-banding pharmacy feed", "Porthiant bandio dosau safonol"
        ),
        tags=("Clinical safety",),
        organisations=("GM-CANCER", "CAVUHB"),
    ),
    RoadmapItemSpec(
        key="neutropenic-sepsis-card",
        placement="later",
        title=Bilingual("Digital neutropenic sepsis alert card", "Cerdyn rhybudd sepsis digidol"),
        tags=("Clinical safety", "Patient portal"),
        organisations=("GM-CANCER", "National"),
    ),
    RoadmapItemSpec(
        key="mobile-outreach-van",
        placement="later",
        title=Bilingual("Mobile outreach chemotherapy unit offline mode"),
        tags=("Accessibility",),
        organisations=("GM-CANCER", "BCUHB"),
    ),
    RoadmapItemSpec(
        key="legacy-chemo-spreadsheets",
        placement="later",
        title=Bilingual("Interim ward spreadsheet import"),
    ),
    RoadmapItemSpec(
        key="blood-check-gate",
        placement="delivered-this-year",
        title=Bilingual("Automated pre-cycle blood-count gate", "Gât cyfrif gwaed awtomatig"),
        phase=Bilingual("Live", "Byw"),
        tags=("Clinical safety",),
        organisations=("GM-CANCER", "VUNHST"),
    ),
    RoadmapItemSpec(
        key="billing-export",
        placement="not-doing",
        title=Bilingual("Private-insurer SACT billing export"),
    ),
)

_RADIOTHERAPY_ITEMS: Final[tuple[RoadmapItemSpec, ...]] = (
    RoadmapItemSpec(
        key="linac-downtime-rebook",
        placement="recently-delivered",
        title=Bilingual(
            "Rapid linac-downtime patient rebooking", "Ail-drefnu cyflym ar beiriant linac"
        ),
        phase=Bilingual("Live", "Byw"),
        tags=("Clinical safety",),
        organisations=("GM-CANCER",),
    ),
    RoadmapItemSpec(
        key="contouring-peer-review",
        placement="now",
        title=Bilingual("Multi-site contouring peer review", "Adolygiad cyfoedion amlinellu"),
        description=Bilingual(
            "Enable consultant oncologists across Welsh centres to peer-review treatment plans.",
            "Galluogi oncolegwyr ymgynghorol ar draws canolfannau Cymru i adolygu cynlluniau.",
        ),
        phase=Bilingual("Beta", "Beta"),
        tags=("MDT coordination", "Clinical safety"),
        organisations=("GM-CANCER", "VUNHST", "BCUHB", "SBUHB"),
    ),
    RoadmapItemSpec(
        key="mri-linac-workflow",
        placement="now",
        title=Bilingual(
            "Adaptive MRI-guided radiotherapy tracking", "Olrhain radiotherapi MRI addasol"
        ),
        phase=Bilingual("Alpha", "Alffa"),
        tags=("Clinical safety",),
        organisations=("GM-CANCER",),
    ),
    RoadmapItemSpec(
        key="patient-prep-videos",
        placement="next",
        title=Bilingual("Bilingual treatment preparation guides", "Canllawiau paratoi dwyieithog"),
        tags=("Welsh language", "Accessibility", "Patient portal"),
        organisations=("GM-CANCER", "National"),
    ),
    RoadmapItemSpec(
        key="transport-coordination",
        placement="later",
        title=Bilingual("Volunteer patient transport sync"),
        tags=("Accessibility",),
        organisations=("GM-CANCER", "SBUHB"),
    ),
    RoadmapItemSpec(
        key="dicom-archive",
        placement="delivered-this-year",
        title=Bilingual("Regional DICOM-RT plan archive", "Archif cynlluniau DICOM-RT ranbarthol"),
        phase=Bilingual("Live", "Byw"),
        tags=("Information governance",),
        organisations=("GM-CANCER", "VUNHST"),
    ),
)

_GENOMIC_PORTAL_ITEMS: Final[tuple[RoadmapItemSpec, ...]] = (
    RoadmapItemSpec(
        key="wgs-pipeline-status",
        placement="recently-delivered",
        title=Bilingual(
            "Whole-genome sequencing turnaround tracker", "Olrhain troi dilyniannu genom cyfan"
        ),
        phase=Bilingual("Live", "Byw"),
        tags=("Genomic data",),
        organisations=("GM-GENOMICS",),
    ),
    RoadmapItemSpec(
        key="variant-curation",
        placement="now",
        title=Bilingual("Collaborative variant classification board", "Bwrdd dosbarthu amrywiadau"),
        description=Bilingual(
            "Record ACMG evidence criteria and dual clinical-scientist sign-off per variant.",
            "Cofnodi meini prawf tystiolaeth ACMG a chymeradwyaeth ddau wyddonydd clinigol.",
        ),
        phase=Bilingual("Beta", "Beta"),
        tags=("Genomic data", "Clinical safety", "MDT coordination"),
        organisations=("GM-GENOMICS", "CAVUHB"),
    ),
    RoadmapItemSpec(
        key="pharmacogenomics-alerts",
        placement="now",
        title=Bilingual("DPYD pharmacogenomic safety alerts", "Rhybuddion ffarmacogenomeg DPYD"),
        phase=Bilingual("Rolling out", "Wrthi'n cael ei gyflwyno"),
        expected_outcome=Bilingual(
            "Prevent severe fluoropyrimidine toxicity before chemotherapy starts.",
            "Atal gwenwyndra difrifol cyn dechrau cemotherapi.",
        ),
        tags=("Genomic data", "Clinical safety"),
        organisations=("GM-GENOMICS", "GM-CANCER", "National"),
    ),
    RoadmapItemSpec(
        key="liquid-biopsy-reports",
        placement="next",
        title=Bilingual("Circulating tumour DNA report viewer", "Gwelydd adroddiadau ctDNA"),
        tags=("Genomic data", "MDT coordination"),
        organisations=("GM-GENOMICS", "VUNHST"),
    ),
    RoadmapItemSpec(
        key="reanalysis-triggers",
        placement="later",
        title=Bilingual("Automated 24-month variant reanalysis queue"),
        tags=("Genomic data", "Research ethics"),
        organisations=("GM-GENOMICS",),
    ),
    RoadmapItemSpec(
        key="family-cascade-letters",
        placement="later",
        title=Bilingual(
            "Bilingual cascade-testing family letters", "Llythyrau profi rhaeadr teuluol"
        ),
        tags=("Welsh language", "Accessibility"),
        organisations=("GM-GENOMICS", "National"),
    ),
    RoadmapItemSpec(
        key="lims-genomics-bridge",
        placement="delivered-this-year",
        title=Bilingual(
            "Structured genomic report export to portal", "Allforio adroddiadau genomig"
        ),
        phase=Bilingual("Live", "Byw"),
        tags=("Genomic data", "Information governance"),
        organisations=("GM-GENOMICS", "CAVUHB"),
    ),
    RoadmapItemSpec(
        key="direct-to-consumer-upload",
        placement="not-doing",
        title=Bilingual("Import of direct-to-consumer ancestry files"),
    ),
)

_RARE_DISEASE_ITEMS: Final[tuple[RoadmapItemSpec, ...]] = (
    RoadmapItemSpec(
        key="hpo-phenotype-capture",
        placement="now",
        title=Bilingual("Structured HPO phenotype intake"),
        description=Bilingual(
            "Capture Human Phenotype Ontology terms during specialist genetics clinics."
        ),
        phase=Bilingual("Alpha", "Alffa"),
        tags=("Genomic data", "Research ethics"),
        organisations=("GM-GENOMICS", "GM-TRIALS"),
    ),
    RoadmapItemSpec(
        key="dynamic-consent",
        placement="now",
        title=Bilingual("Electronic dynamic research consent"),
        phase=Bilingual("Alpha", "Alffa"),
        tags=("Research ethics", "Information governance"),
        organisations=("GM-TRIALS", "GM-GENOMICS"),
    ),
    RoadmapItemSpec(
        key="cohort-discovery",
        placement="next",
        title=Bilingual("De-identified cohort feasibility query"),
        tags=("Genomic data", "Information governance"),
        organisations=("GM-TRIALS",),
    ),
    RoadmapItemSpec(
        key="annual-registry-summary",
        placement="later",
        title=Bilingual("Patient-friendly annual cohort newsletter"),
        tags=("Patient portal", "Accessibility"),
        organisations=("GM-TRIALS", "National"),
    ),
)

_RDC_ITEMS: Final[tuple[RoadmapItemSpec, ...]] = (
    RoadmapItemSpec(
        key="vague-symptom-referral",
        placement="recently-delivered",
        title=Bilingual(
            "Electronic vague-symptom GP referral form", "Ffurflen atgyfeirio symptomau amwys"
        ),
        phase=Bilingual("Live", "Byw"),
        tags=("Clinical safety", "MDT coordination"),
        organisations=("GM-CANCER", "SBUHB", "CAVUHB"),
    ),
    RoadmapItemSpec(
        key="same-day-ct-slot",
        placement="now",
        title=Bilingual("Same-day CT reporting priority queue", "Ciw blaenoriaeth adrodd CT"),
        description=Bilingual(
            "Guarantee radiologist reporting within four hours for Rapid Diagnostic Centre scans.",
            "Sicrhau adroddiad radiolegydd o fewn pedair awr ar gyfer sganiau canolfan "
            "ddiagnostig.",
        ),
        phase=Bilingual("Beta", "Beta"),
        tags=("Clinical safety",),
        organisations=("GM-CANCER", "SBUHB", "BCUHB"),
    ),
    RoadmapItemSpec(
        key="navigator-caseload",
        placement="now",
        title=Bilingual("Cancer navigator patient tracker", "Olrhain cleifion llywiwr canser"),
        phase=Bilingual("Beta", "Beta"),
        tags=("MDT coordination", "Welsh language"),
        organisations=("GM-CANCER",),
    ),
    RoadmapItemSpec(
        key="gp-reassurance-letter",
        placement="next",
        title=Bilingual("Structured non-cancer discharge advice", "Cyngor rhyddhau di-ganser"),
        tags=("Welsh language", "Accessibility"),
        organisations=("GM-CANCER", "National"),
    ),
    RoadmapItemSpec(
        key="regional-outcomes-audit",
        placement="later",
        title=Bilingual("All-Wales RDC diagnostic yield audit"),
        tags=("Information governance",),
        organisations=("GM-CANCER", "VUNHST"),
    ),
    RoadmapItemSpec(
        key="triage-telephone-template",
        placement="delivered-this-year",
        title=Bilingual("Nurse-led telephone triage script", "Sgript brysbennu ffôn nyrs"),
        phase=Bilingual("Live", "Byw"),
        tags=("Clinical safety",),
        organisations=("GM-CANCER",),
    ),
)

_DIGITAL_PATHOLOGY_ITEMS: Final[tuple[RoadmapItemSpec, ...]] = (
    RoadmapItemSpec(
        key="whole-slide-viewer",
        placement="recently-delivered",
        title=Bilingual(
            "Browser-based whole-slide image viewer", "Gwelydd delweddau sleidiau cyfan"
        ),
        phase=Bilingual("Live", "Byw"),
        tags=("Clinical safety",),
        organisations=("GM-CANCER", "CAVUHB"),
    ),
    RoadmapItemSpec(
        key="second-opinion-routing",
        placement="now",
        title=Bilingual(
            "Cross-centre sub-specialty second opinion",
            "Ail farn is-arbenigol ar draws canolfannau",
        ),
        phase=Bilingual("Beta", "Beta"),
        tags=("MDT coordination", "Clinical safety"),
        organisations=("GM-CANCER", "VUNHST", "BCUHB", "SBUHB"),
    ),
    RoadmapItemSpec(
        key="scanner-qc-alerts",
        placement="next",
        title=Bilingual("Automated out-of-focus slide QC", "Gwiriad ansawdd sleidiau awtomatig"),
        tags=("Clinical safety",),
        organisations=("GM-CANCER",),
    ),
    RoadmapItemSpec(
        key="ai-prostate-triage",
        placement="later",
        title=Bilingual("Evaluated prostate biopsy decision support"),
        tags=("Research ethics", "Clinical safety"),
        organisations=("GM-CANCER", "GM-TRIALS"),
    ),
    RoadmapItemSpec(
        key="slide-retention-tiering",
        placement="delivered-this-year",
        title=Bilingual(
            "Tiered cloud archive for historic slides", "Archif cwmwl haenog i sleidiau"
        ),
        phase=Bilingual("Live", "Byw"),
        tags=("Information governance",),
        organisations=("GM-CANCER",),
    ),
)

_SURVIVORSHIP_ITEMS: Final[tuple[RoadmapItemSpec, ...]] = (
    RoadmapItemSpec(
        key="holistic-needs",
        placement="recently-delivered",
        title=Bilingual("Digital Holistic Needs Assessment", "Asesiad Anghenion Cyfannol Digidol"),
        phase=Bilingual("Live", "Byw"),
        tags=("Patient portal", "Welsh language", "Accessibility"),
        organisations=("GM-CANCER", "National"),
    ),
    RoadmapItemSpec(
        key="treatment-summary",
        placement="now",
        title=Bilingual("End-of-treatment patient summary", "Crynodeb diwedd triniaeth i gleifion"),
        description=Bilingual(
            "Share a plain-language summary of treatment, late effects and warning signs.",
            "Rhannu crynodeb iaith glir o driniaeth, effeithiau hwyr ac arwyddion rhybudd.",
        ),
        phase=Bilingual("Beta", "Beta"),
        tags=("Patient portal", "Welsh language"),
        organisations=("GM-CANCER", "VUNHST"),
    ),
    RoadmapItemSpec(
        key="wellbeing-events",
        placement="now",
        title=Bilingual("Regional health and wellbeing calendar", "Calendr iechyd a llesiant"),
        phase=Bilingual("Beta", "Beta"),
        tags=("Accessibility", "Welsh language"),
        organisations=("GM-CANCER", "SBUHB", "CAVUHB"),
    ),
    RoadmapItemSpec(
        key="late-effects-clinic",
        placement="next",
        title=Bilingual("Late-effects self-referral questionnaire", "Holwyddorydd effeithiau hwyr"),
        tags=("Patient portal", "Clinical safety"),
        organisations=("GM-CANCER",),
    ),
    RoadmapItemSpec(
        key="carer-support-signposting",
        placement="later",
        title=Bilingual("Dedicated carer wellbeing signposting", "Cyfeirio llesiant gofalwyr"),
        tags=("Accessibility", "Welsh language"),
        organisations=("GM-CANCER", "National"),
    ),
)


GLAN_MOR_ROADMAPS: Final = TenantRoadmapsSpec(
    roadmaps=(
        # 1. Published, draft ahead + TWO independent co-lead scratches (5 snapshots, 2 pubs).
        RoadmapSpec(
            slug="oncology-chemo-prescribing",
            short_name="SACT Prescribing",
            title=Bilingual(
                "Systemic Anti-Cancer Therapy Prescribing",
                "Rhagnodi Therapi Gwrth-Ganser Systemig",
            ),
            family="Cancer & Oncology",
            category="Specialist Oncology",
            status_label=Bilingual("Beta", "Beta"),
            product_lead="Glan Môr Oncology Pharmacy",
            last_updated=date(2024, 10, 12),
            vision=Bilingual(
                "Safe, protocol-driven systemic cancer prescribing across every day unit.",
                "Rhagnodi canser systemig diogel, wedi'i yrru gan brotocol ym mhob uned dydd.",
            ),
            items=_SACT_ITEMS,
            events=(
                SaveEvent(
                    persona_key="glan_mor_product_lead",
                    label="v2",
                    note="Removed interim spreadsheet import after protocol library launch",
                    roadmap=RoadmapMetadataEdit(last_updated=date(2024, 11, 4)),
                    removed_items=("legacy-chemo-spreadsheets",),
                ),
                PublishEvent(
                    persona_key="glan_mor_product_lead",
                    note="Published November SACT roadmap",
                ),
                SaveEvent(
                    persona_key="cross_trust_lead",
                    label="v3",
                    note="Updated infusion chair scheduling to Rolling out",
                    roadmap=RoadmapMetadataEdit(
                        status_label=Bilingual("Live", "Byw"),
                        last_updated=date(2024, 12, 6),
                    ),
                    updated_items=(
                        RoadmapItemEdit(
                            key="chair-scheduling",
                            phase=Bilingual("Rolling out", "Wrthi'n cael ei gyflwyno"),
                        ),
                    ),
                ),
                PublishEvent(
                    persona_key="glan_mor_admin",
                    note="Published December SACT milestone",
                ),
                SaveEvent(
                    persona_key="glan_mor_product_lead",
                    note="Drafted immunotherapy card item for Q1 clinical board",
                    roadmap=RoadmapMetadataEdit(last_updated=date(2025, 1, 10)),
                    added_items=(
                        RoadmapItemSpec(
                            key="immunotherapy-alert-card",
                            placement="next",
                            title=Bilingual(
                                "Immunotherapy side-effect alert card",
                                "Cerdyn rhybudd sgil-effeithiau imiwnotherapi",
                            ),
                            tags=("Clinical safety", "Patient portal"),
                            organisations=("GM-CANCER", "National"),
                        ),
                    ),
                ),
            ),
        ),
        # 2. Published & up-to-date (3 snapshots, 1 publication).
        RoadmapSpec(
            slug="radiotherapy-planning",
            short_name="Radiotherapy",
            title=Bilingual(
                "Radiotherapy Pathway & Scheduling", "Llwybr ac Amserlennu Radiotherapi"
            ),
            family="Cancer & Oncology",
            category="Specialist Oncology",
            status_label=Bilingual("Live", "Byw"),
            product_lead="Radiotherapy Physics & Planning",
            last_updated=date(2024, 11, 19),
            items=_RADIOTHERAPY_ITEMS,
            events=(
                SaveEvent(
                    persona_key="glan_mor_product_lead",
                    note="Added brachytherapy pathway tracking",
                    roadmap=RoadmapMetadataEdit(last_updated=date(2024, 12, 13)),
                    added_items=(
                        RoadmapItemSpec(
                            key="brachytherapy-slot-board",
                            placement="next",
                            title=Bilingual(
                                "Brachytherapy theatre slot coordination",
                                "Cydgysylltu slotiau theatr bracytherapi",
                            ),
                            tags=("MDT coordination",),
                            organisations=("GM-CANCER", "VUNHST"),
                        ),
                    ),
                ),
                PublishEvent(
                    persona_key="glan_mor_product_lead",
                    note="Published December Radiotherapy roadmap",
                ),
            ),
        ),
        # 3. Published, rolled back to earlier snapshot; ended assignment for Llio.
        RoadmapSpec(
            slug="genomic-variant-portal",
            short_name="Genomics Portal",
            title=Bilingual(
                "Genomic Variant Interpretation Portal", "Porth Dehongli Amrywiadau Genomig"
            ),
            family="Genomics & Precision Medicine",
            category="Genomics & Specialist Labs",
            status_label=Bilingual("Live", "Byw"),
            product_lead="Wales Genomics Informatics",
            last_updated=date(2024, 10, 25),
            items=_GENOMIC_PORTAL_ITEMS,
            events=(
                PublishEvent(
                    persona_key="glan_mor_product_lead",
                    snapshot_label="initial",
                    note="Published baseline Genomics Portal roadmap",
                ),
                SaveEvent(
                    persona_key="glan_mor_product_lead",
                    label="v2",
                    note="Moved liquid biopsy viewer into Now for trial pilot",
                    roadmap=RoadmapMetadataEdit(last_updated=date(2024, 12, 2)),
                    updated_items=(
                        RoadmapItemEdit(
                            key="liquid-biopsy-reports",
                            placement="now",
                            phase=Bilingual("Alpha", "Alffa"),
                        ),
                    ),
                ),
                PublishEvent(
                    persona_key="glan_mor_product_lead",
                    note="Published v2 with ctDNA pilot",
                ),
                PublishEvent(
                    persona_key="glan_mor_admin",
                    snapshot_label="initial",
                    note="Reverted to v1 until ctDNA assay validation completes",
                ),
            ),
        ),
        # 4. Never published + Ieuan's private scratch, created by person.
        RoadmapSpec(
            slug="rare-disease-registry",
            short_name="Rare Disease Registry",
            title=Bilingual("Rare Disease Cohort Registry"),
            created_by="cross_trust_lead",
            family="Genomics & Precision Medicine",
            category="Clinical Research & Trials",
            status_label=Bilingual("Discovery", "Darganfod"),
            last_updated=date(2024, 12, 17),
            items=_RARE_DISEASE_ITEMS,
            events=(
                SaveEvent(
                    persona_key="cross_trust_lead",
                    note="Added biobank sample linkage following ethics workshop",
                    roadmap=RoadmapMetadataEdit(last_updated=date(2025, 1, 5)),
                    added_items=(
                        RoadmapItemSpec(
                            key="biobank-linkage",
                            placement="next",
                            title=Bilingual("Biobank sample provenance linkage"),
                            tags=("Genomic data", "Research ethics"),
                            organisations=("GM-TRIALS", "GM-GENOMICS"),
                        ),
                    ),
                ),
            ),
        ),
        # 5. Published with unpublished shared-draft changes, 0 leads + Siân (Admin) scratch.
        RoadmapSpec(
            slug="rapid-diagnostic-centres",
            short_name="Rapid Diagnostics",
            title=Bilingual("Rapid Diagnostic Centres", "Canolfannau Diagnostig Cyflym"),
            family="Diagnostics & Imaging",
            category="Imaging & Screening",
            status_label=Bilingual("Live", "Byw"),
            product_lead="Diagnostics Transformation",
            last_updated=date(2024, 11, 11),
            items=_RDC_ITEMS,
            events=(
                PublishEvent(
                    persona_key="glan_mor_admin",
                    note="Published November Rapid Diagnostic Centres roadmap",
                ),
                SaveEvent(
                    persona_key="glan_mor_admin_multi",
                    note="Added rural outreach clinic pilot to draft",
                    roadmap=RoadmapMetadataEdit(last_updated=date(2025, 1, 8)),
                    added_items=(
                        RoadmapItemSpec(
                            key="rural-mobile-ct",
                            placement="next",
                            title=Bilingual(
                                "Mobile CT scanner scheduling for rural clinics",
                                "Amserlennu sganiwr CT symudol mewn clinigau gwledig",
                            ),
                            tags=("Accessibility",),
                            organisations=("GM-CANCER", "BCUHB"),
                        ),
                    ),
                ),
            ),
        ),
        # 6. Previously published, now unpublished + Harri's private scratch.
        RoadmapSpec(
            slug="digital-pathology-network",
            short_name="Digital Pathology",
            title=Bilingual("Digital Pathology Slide Sharing", "Rhannu Sleidiau Patholeg Ddigidol"),
            family="Diagnostics & Imaging",
            category="Imaging & Screening",
            status_label=Bilingual("Beta", "Beta"),
            last_updated=date(2024, 11, 27),
            items=_DIGITAL_PATHOLOGY_ITEMS,
            events=(
                PublishEvent(
                    persona_key="glan_mor_product_lead",
                    note="Published initial Digital Pathology roadmap",
                ),
                SaveEvent(
                    persona_key="glan_mor_product_lead",
                    note="Added trainee pathology teaching slide deck",
                    roadmap=RoadmapMetadataEdit(last_updated=date(2024, 12, 21)),
                    added_items=(
                        RoadmapItemSpec(
                            key="teaching-slide-library",
                            placement="later",
                            title=Bilingual(
                                "Anonymised training slide archive",
                                "Archif sleidiau hyfforddi di-enw",
                            ),
                            tags=("Information governance",),
                            organisations=("GM-CANCER", "CAVUHB"),
                        ),
                    ),
                ),
                UnpublishEvent(
                    persona_key="glan_mor_admin",
                    note="Unpublished pending regional scanner procurement sign-off",
                ),
            ),
        ),
        # 7. Published & up-to-date.
        RoadmapSpec(
            slug="cancer-survivorship-hub",
            short_name="Survivorship Hub",
            title=Bilingual(
                "Living With and Beyond Cancer Hub",
                "Canolfan Byw Gyda a Thu Hwnt i Ganser",
            ),
            family="Patient Support & Survivorship",
            category="Patient & Carer Support",
            status_label=Bilingual("Live", "Byw"),
            product_lead="Patient Experience team",
            last_updated=date(2024, 12, 1),
            items=_SURVIVORSHIP_ITEMS,
            events=(
                SaveEvent(
                    persona_key="cross_trust_lead",
                    note="Added Welsh peer-mentoring sign-up",
                    roadmap=RoadmapMetadataEdit(last_updated=date(2024, 12, 19)),
                    added_items=(
                        RoadmapItemSpec(
                            key="peer-mentoring",
                            placement="next",
                            title=Bilingual(
                                "Welsh-language peer mentoring match",
                                "Paru mentora cymheiriaid yn Gymraeg",
                            ),
                            tags=("Welsh language", "Patient portal"),
                            organisations=("GM-CANCER", "National"),
                        ),
                    ),
                ),
                PublishEvent(
                    persona_key="cross_trust_lead",
                    note="Published December Survivorship Hub roadmap",
                ),
            ),
        ),
        # 8. No product family, never published, empty (0 items), 0 leads.
        RoadmapSpec(
            slug="clinical-trials-matching",
            short_name="Trials Matching",
            title=Bilingual("Clinical Trials Participant Matching"),
        ),
        # 9. Retired after publication, using the retired family.
        RoadmapSpec(
            slug="paper-mdt-packets",
            short_name="Paper MDT",
            title=Bilingual("Paper MDT Meeting Packets", "Pecynnau Cyfarfod MDT Papur"),
            family="Legacy Paper Charts",
            items=(
                RoadmapItemSpec(
                    key="retire-paper-binders",
                    placement="delivered-this-year",
                    title=Bilingual("Retire printed weekly MDT binders"),
                    tags=("Paper consent",),
                    organisations=("GM-CANCER",),
                ),
            ),
            events=(
                PublishEvent(
                    persona_key="glan_mor_admin",
                    note="Final snapshot before retiring paper MDT workflow",
                ),
                RetireEvent(
                    persona_key="glan_mor_admin",
                    note="Retired following national digital MDT rollout",
                ),
            ),
        ),
        # 10. Retired never published.
        RoadmapSpec(
            slug="legacy-biobank-index",
            short_name="Legacy Biobank",
            title=Bilingual("Legacy Biobank Index"),
            family="Clinical Trials & Research",
            items=(
                RoadmapItemSpec(
                    key="freezer-spreadsheet-sunset",
                    placement="delivered-this-year",
                    title=Bilingual("Archive legacy freezer index database"),
                    tags=("Paper consent",),
                    organisations=("GM-TRIALS",),
                ),
            ),
            events=(
                RetireEvent(
                    persona_key="glan_mor_admin_multi",
                    note="Retired — superseded by governed cohort registry",
                ),
            ),
        ),
    ),
    assigned_by="glan_mor_admin",
    # `glan_mor_unassigned_lead` (Llio Parry) holds only an ended assignment; `gen_glan_mor_lead_2`
    # holds 0 assignments. `gen_multi_dhcw_glan_mor` is a multi-tenant generated Product Lead.
    assignments=(
        RoadmapAssignmentSpec(
            slug="oncology-chemo-prescribing", persona_key="glan_mor_product_lead"
        ),
        RoadmapAssignmentSpec(slug="oncology-chemo-prescribing", persona_key="cross_trust_lead"),
        RoadmapAssignmentSpec(slug="radiotherapy-planning", persona_key="glan_mor_product_lead"),
        RoadmapAssignmentSpec(slug="genomic-variant-portal", persona_key="glan_mor_product_lead"),
        RoadmapAssignmentSpec(slug="genomic-variant-portal", persona_key="gen_glan_mor_lead_1"),
        RoadmapAssignmentSpec(
            slug="genomic-variant-portal", persona_key="glan_mor_unassigned_lead", ended=True
        ),
        RoadmapAssignmentSpec(slug="rare-disease-registry", persona_key="cross_trust_lead"),
        RoadmapAssignmentSpec(slug="rare-disease-registry", persona_key="gen_multi_dhcw_glan_mor"),
        RoadmapAssignmentSpec(
            slug="digital-pathology-network", persona_key="glan_mor_product_lead"
        ),
        RoadmapAssignmentSpec(slug="cancer-survivorship-hub", persona_key="cross_trust_lead"),
    ),
    scratches=(
        # Co-lead 1 (Harri) scratch on draft-ahead SACT roadmap (with private `newTags`).
        RoadmapScratchSpec(
            slug="oncology-chemo-prescribing",
            persona_key="glan_mor_product_lead",
            new_tags=("Aseptic pharmacy",),
            item_edits=(
                ScratchItemEditSpec(
                    key="dose-banding-sync",
                    placement="now",
                    phase="Beta",
                    tags=("Clinical safety", "Aseptic pharmacy"),
                ),
            ),
        ),
        # Co-lead 2 (Ieuan) independent scratch on the SAME roadmap.
        RoadmapScratchSpec(
            slug="oncology-chemo-prescribing",
            persona_key="cross_trust_lead",
            item_edits=(
                ScratchItemEditSpec(
                    key="toxicity-grading",
                    phase="Rolling out",
                ),
            ),
        ),
        # Never published + Ieuan's private scratch.
        RoadmapScratchSpec(
            slug="rare-disease-registry",
            persona_key="cross_trust_lead",
            roadmap=ScratchRoadmapEditSpec(status_label="Alpha"),
            new_items=(
                ScratchNewItemSpec(
                    key="welsh-patient-leaflet",
                    placement="next",
                    title="Bilingual participant information leaflet",
                    tags=("Welsh language", "Research ethics"),
                    organisations=("GM-TRIALS",),
                ),
            ),
        ),
        # Draft ahead, 0 assigned leads + Siân (Admin) private scratch.
        RoadmapScratchSpec(
            slug="rapid-diagnostic-centres",
            persona_key="glan_mor_admin",
            item_edits=(
                ScratchItemEditSpec(
                    key="same-day-ct-slot",
                    phase="Live",
                ),
            ),
        ),
        # Previously published, now unpublished + Harri's private scratch.
        RoadmapScratchSpec(
            slug="digital-pathology-network",
            persona_key="glan_mor_product_lead",
            item_edits=(
                ScratchItemEditSpec(
                    key="scanner-qc-alerts",
                    placement="now",
                    phase="Alpha",
                ),
            ),
        ),
    ),
)
