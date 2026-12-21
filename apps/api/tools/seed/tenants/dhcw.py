"""DHCW seeded roadmaps, multi-snapshot timelines, assignments and private scratches.

Covers every roadmap state combination across six populated families, one empty family
(`Digital Standards & Interoperability`) and `No product family`:
- Published & up-to-date (`nhs-wales-app`, `welsh-nursing-care-record`, `cancer-informatics`,
  `urgent-care-triage`)
- Published with unpublished shared-draft changes (`laboratory-information-network`,
  `gp-clinical-systems`, `patient-messaging`, `shared-care-record`)
- Published rolled back to an earlier snapshot (`welsh-clinical-portal`)
- Previously published, now unpublished (`electronic-prescribing`,
  `population-health-analytics`)
- Never published with items (`choose-pharmacy`, `digital-appointment-booking`,
  `community-pharmacy-referrals`) and empty (`national-data-resource`)
- Retired after publish (`welsh-patient-administration`) and retired never published
  (`fax-referral-gateway`)
- Private scratches layered onto published, draft-ahead, never-published and unpublished
  roadmaps, including two co-leads holding independent scratches on `patient-messaging`,
  private pending `newTags`, and Admin scratches on unassigned and led roadmaps.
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

# NHS Wales App: builds across 3 snapshots and 2 publications to the canonical 8 items across
# all 6 placements (out-of-order tags, bilingual/shorter-Welsh/English-only details; STY-136).
_NHS_APP_INITIAL_ITEMS: Final[tuple[RoadmapItemSpec, ...]] = (
    RoadmapItemSpec(
        key="repeat-prescriptions",
        placement="recently-delivered",
        title=Bilingual("Order repeat prescriptions", "Archebu presgripsiynau amlroddadwy"),
        description=Bilingual(
            "Order your repeat medicines from your GP practice in the app.",
            "Archebwch eich meddyginiaethau amlroddadwy gan eich practis meddyg teulu yn yr ap.",
        ),
        phase=Bilingual("Beta", "Beta"),
        expected_outcome=Bilingual(
            "Routine prescription orders handled in the app.",
            "Archebion presgripsiwn arferol yn cael eu trin yn yr ap.",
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
        phase=Bilingual("Alpha", "Alffa"),
        tags=("Welsh language", "Accessibility"),
        organisations=("CAVUHB", "SBUHB"),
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
)

_NHS_APP_V2_ITEMS: Final[tuple[RoadmapItemSpec, ...]] = (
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
        key="wearable-data",
        placement="later",
        title=Bilingual("Share data from wearable devices"),
    ),
)

_NHS_APP_V3_ITEMS: Final[tuple[RoadmapItemSpec, ...]] = (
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

_PATIENT_MESSAGING_ITEMS: Final[tuple[RoadmapItemSpec, ...]] = (
    RoadmapItemSpec(
        key="sms-fallback",
        placement="recently-delivered",
        title=Bilingual("SMS fallback for unread alerts", "Neges destun os na ddarllenir rhybudd"),
        description=Bilingual(
            "Send an SMS automatically if an app notification stays unread for 24 hours.",
            "Anfon neges destun yn awtomatig os bydd hysbysiad ap heb ei ddarllen am 24 awr.",
        ),
        phase=Bilingual("Live", "Byw"),
        tags=("Accessibility", "Mobile first"),
        organisations=("National",),
    ),
    RoadmapItemSpec(
        key="clinic-reminders",
        placement="now",
        title=Bilingual("Outpatient clinic reminders", "Nodiadau atgoffa clinig cleifion allanol"),
        description=Bilingual(
            "Notify patients seven days and two days ahead of scheduled hospital clinics.",
            "Hysbysu cleifion saith diwrnod a dau ddiwrnod cyn clinigau ysbyty.",
        ),
        phase=Bilingual("Beta", "Beta"),
        expected_outcome=Bilingual(
            "Fewer missed outpatient slots and earlier cancellations.",
            "Llai o apwyntiadau a gollwyd a chanslo cynharach.",
        ),
        details=Bilingual(
            "Automatic reminder schedule\n"
            "- Seven-day notice with clinic location\n"
            "-- Includes Welsh language preference\n"
            "- Two-day confirmation link",
            "Amserlen atgoffa awtomatig\n"
            "- Hysbysiad saith diwrnod gyda lleoliad y clinig\n"
            "-- Yn cynnwys dewis iaith Gymraeg\n"
            "- Dolen gadarnhau dau ddiwrnod",
        ),
        tags=("Outpatients", "Welsh language"),
        organisations=("CAVUHB", "ABUHB", "SBUHB"),
    ),
    RoadmapItemSpec(
        key="two-way-replies",
        placement="next",
        title=Bilingual(
            "Two-way pre-clinic questionnaires", "Holwyddoryddion dwy ffordd cyn clinig"
        ),
        description=Bilingual(
            "Let patients confirm attendance or ask to rebook straight from the message.",
            "Gadael i gleifion gadarnhau presenoldeb neu ofyn am ail-drefnu o'r neges.",
        ),
        phase=Bilingual("Alpha", "Alffa"),
        tags=("Outpatients", "Accessibility"),
        organisations=("CAVUHB", "BCUHB"),
    ),
    RoadmapItemSpec(
        key="screening-invites",
        placement="next",
        title=Bilingual("Digital screening invitations", "Gwahoddiadau sgrinio digidol"),
        description=Bilingual(
            "Deliver bowel, cervical and abdominal aortic screening invites digitally.",
            "Dosbarthu gwahoddiadau sgrinio yn ddigidol ledled Cymru.",
        ),
        tags=("Welsh language", "Data sharing"),
        organisations=("National", "PHW"),
    ),
    RoadmapItemSpec(
        key="letter-archive",
        placement="later",
        title=Bilingual("Searchable message and letter archive"),
        description=Bilingual(
            "Keep historic clinical messages available for patients to download as PDF."
        ),
        tags=("Accessibility",),
        organisations=("National",),
    ),
    RoadmapItemSpec(
        key="legacy-pager-bridge",
        placement="later",
        title=Bilingual("Legacy clinic pager bridge"),
    ),
    RoadmapItemSpec(
        key="welsh-templates",
        placement="delivered-this-year",
        title=Bilingual(
            "Bilingual NHS Wales message templates", "Templedi negeseuon dwyieithog GIG Cymru"
        ),
        phase=Bilingual("Live", "Byw"),
        tags=("Welsh language", "Accessibility"),
        organisations=("National", "DHCW"),
    ),
)

_APPOINTMENT_BOOKING_ITEMS: Final[tuple[RoadmapItemSpec, ...]] = (
    RoadmapItemSpec(
        key="self-rebook",
        placement="now",
        title=Bilingual("Patient self-rebooking", "Ail-drefnu apwyntiadau gan gleifion"),
        description=Bilingual(
            "Allow patients to pick an alternative clinic slot without ringing booking desks.",
            "Caniatáu i gleifion ddewis amser clinig arall heb ffonio'r ddesg drefnu.",
        ),
        phase=Bilingual("Beta", "Beta"),
        tags=("Outpatients", "Mobile first"),
        organisations=("CAVUHB", "CTMUHB"),
    ),
    RoadmapItemSpec(
        key="waiting-list-validation",
        placement="now",
        title=Bilingual("Waiting list check-ins", "Gwirio rhestrau aros"),
        description=Bilingual(
            "Ask long-waiting patients quarterly whether they still need their referral.",
            "Gofyn i gleifion ar restrau aros bob chwarter a ydynt yn dal angen eu hatgyfeiriad.",
        ),
        phase=Bilingual("Alpha", "Alffa"),
        expected_outcome=Bilingual(
            "Accurate outpatient waiting lists and faster offers for active referrals.",
            "Rhestrau aros cywirach a chynigion cyflymach i gleifion.",
        ),
        tags=("Outpatients", "Clinical workflow"),
        organisations=("National", "P&I"),
    ),
    RoadmapItemSpec(
        key="interpreter-requests",
        placement="next",
        title=Bilingual("Interpreter and access needs capture", "Cofnodi anghenion mynediad"),
        description=Bilingual(
            "Record Welsh, BSL or spoken-language interpreter needs during booking.",
            "Cofnodi anghenion cyfieithu Cymraeg, BSL neu ieithoedd eraill wrth drefnu.",
        ),
        tags=("Accessibility", "Welsh language"),
        organisations=("National",),
    ),
    RoadmapItemSpec(
        key="short-notice-offers",
        placement="later",
        title=Bilingual("Short-notice cancellation fills", "Llenwi slotiau a ganslwyd yn fyr"),
        description=Bilingual(
            "Offer cancelled slots within 48 hours to patients who opted in for short notice.",
            "Cynnig slotiau a ganslwyd o fewn 48 awr i gleifion sy'n barod i fynychu'n fyr.",
        ),
        tags=("Outpatients",),
        organisations=("ABUHB", "SBUHB"),
    ),
    RoadmapItemSpec(
        key="private-clinic-sync",
        placement="not-doing",
        title=Bilingual("Direct private-sector clinic bookings"),
        description=Bilingual(
            "Private providers continue to receive commissioned referrals via health board PAS."
        ),
    ),
)

_CLINICAL_PORTAL_ITEMS: Final[tuple[RoadmapItemSpec, ...]] = (
    RoadmapItemSpec(
        key="single-sign-on",
        placement="recently-delivered",
        title=Bilingual("Smartcard-free Entra sign-in", "Mewngofnodi Entra heb gerdyn smart"),
        phase=Bilingual("Live", "Byw"),
        tags=("Cyber security", "Clinical workflow"),
        organisations=("National", "DHCW"),
    ),
    RoadmapItemSpec(
        key="unified-results",
        placement="now",
        title=Bilingual("Unified pathology and radiology view", "Golwg unedig patholeg a radioleg"),
        description=Bilingual(
            "Display cross-border Welsh laboratory and imaging reports in one clinical timeline.",
            "Dangos adroddiadau labordy a delweddu ar draws Cymru mewn un llinell amser.",
        ),
        phase=Bilingual("Live", "Byw"),
        details=Bilingual(
            "Cross-health-board diagnostic view\n"
            "- Abnormal results highlighted first\n"
            "-- Trend graphs for serial bloods\n"
            "- Direct PACS image launch"
        ),
        tags=("Patient safety", "Data sharing", "Clinical workflow"),
        organisations=("National", "BCUHB", "CAVUHB"),
    ),
    RoadmapItemSpec(
        key="discharge-summaries",
        placement="now",
        title=Bilingual("Structured e-discharge summaries", "Crynodebau rhyddhau strwythuredig"),
        description=Bilingual(
            "Send coded medicines and follow-up actions to GP practices within 24 hours.",
            "Anfon meddyginiaethau a chamau dilynol i bractisau meddygon teulu o fewn 24 awr.",
        ),
        phase=Bilingual("Rolling out", "Wrthi'n cael ei gyflwyno"),
        expected_outcome=Bilingual(
            "Safer transitions of care between hospital wards and primary care.",
            "Trosglwyddo gofal mwy diogel rhwng wardiau ysbyty a gofal sylfaenol.",
        ),
        tags=("Patient safety", "Interoperability"),
        organisations=("ABUHB", "CTMUHB", "HDUHB", "SBUHB"),
    ),
    RoadmapItemSpec(
        key="allergy-banner",
        placement="now",
        title=Bilingual("Persistent national allergy banner", "Baner alergeddau genedlaethol"),
        phase=Bilingual("Beta", "Beta"),
        tags=("Patient safety",),
        organisations=("National",),
    ),
    RoadmapItemSpec(
        key="clinical-documents",
        placement="next",
        title=Bilingual("Scanned clinic letters search", "Chwilio llythyrau clinig wedi'u sganio"),
        description=Bilingual(
            "Filter uploaded clinic letters by specialty, author and hospital site."
        ),
        tags=("Clinical workflow",),
        organisations=("BCUHB", "PTHB"),
    ),
    RoadmapItemSpec(
        key="maternity-summary",
        placement="next",
        title=Bilingual("Maternity care summary tab", "Tab crynodeb gofal mamolaeth"),
        phase=Bilingual("Discovery", "Darganfod"),
        tags=("Data sharing",),
        organisations=("CAVUHB", "SBUHB"),
    ),
    RoadmapItemSpec(
        key="mobile-ward-view",
        placement="later",
        title=Bilingual("Tablet-first ward round layout"),
        tags=("Mobile first", "Clinical workflow"),
        organisations=("National",),
    ),
    RoadmapItemSpec(
        key="gp-summary-v3",
        placement="delivered-this-year",
        title=Bilingual(
            "Welsh GP Record real-time feed", "Porthiant amser real Cofnod Meddyg Teulu"
        ),
        phase=Bilingual("Live", "Byw"),
        tags=("Data sharing", "Integration"),
        organisations=("National",),
    ),
    RoadmapItemSpec(
        key="desktop-tray-notifier",
        placement="not-doing",
        title=Bilingual("Windows desktop tray alert client"),
        description=Bilingual(
            "Browser-based clinical inbox alerts replace locally installed desktop agents."
        ),
    ),
)

_SHARED_CARE_RECORD_ITEMS: Final[tuple[RoadmapItemSpec, ...]] = (
    RoadmapItemSpec(
        key="core-demographics",
        placement="recently-delivered",
        title=Bilingual("Real-time EMPI patient matching", "Paru cleifion EMPI mewn amser real"),
        phase=Bilingual("Live", "Byw"),
        tags=("Patient safety", "Interoperability"),
        organisations=("National", "DHCW"),
    ),
    RoadmapItemSpec(
        key="social-care-summary",
        placement="now",
        title=Bilingual(
            "Local authority social care alerts", "Rhybuddion gofal cymdeithasol awdurdodau lleol"
        ),
        description=Bilingual(
            "Surface key worker contacts, safeguarding flags and care package status to "
            "clinicians.",
            "Dangos manylion gweithiwr allweddol, baneri diogelu a phecynnau gofal i glinigwyr.",
        ),
        phase=Bilingual("Beta", "Beta"),
        details=Bilingual(
            "Shared health and social care flags\n"
            "- Named social worker contact\n"
            "- Active domiciliary care package\n"
            "-- Alerts when care is paused during admission",
            "Baneri iechyd a gofal cymdeithasol a rennir\n"
            "- Cyswllt gweithiwr cymdeithasol a enwir\n"
            "- Pecyn gofal cartref gweithredol\n"
            "-- Rhybuddion pan fydd gofal yn oedi yn ystod derbyniad",
        ),
        tags=("Data sharing", "Patient safety", "Interoperability"),
        organisations=("CAVUHB", "CTMUHB", "ABUHB"),
    ),
    RoadmapItemSpec(
        key="respect-plans",
        placement="now",
        title=Bilingual("Emergency care and ReSPECT plans", "Cynlluniau gofal brys a ReSPECT"),
        description=Bilingual(
            "Make agreed escalation and resuscitation preferences visible to ambulance crews.",
            "Gwneud dewisiadau gofal brys yn weladwy i griwiau ambiwlans ac adrannau brys.",
        ),
        phase=Bilingual("Beta", "Beta"),
        expected_outcome=Bilingual(
            "Paramedics and ED clinicians act immediately on the person's recorded wishes.",
            "Parafeddygon a chlinigwyr brys yn gweithredu ar ddymuniadau'r claf yn syth.",
        ),
        tags=("Patient safety", "Clinical workflow"),
        organisations=("National", "WAST"),
    ),
    RoadmapItemSpec(
        key="mental-health-crisis-plan",
        placement="now",
        title=Bilingual("Crisis contingency summaries", "Crynodebau cynllun argyfwng"),
        phase=Bilingual("Alpha", "Alffa"),
        tags=("Patient safety", "Data sharing"),
        organisations=("BCUHB", "HDUHB", "WAST"),
    ),
    RoadmapItemSpec(
        key="community-pharmacy-view",
        placement="next",
        title=Bilingual("Read-only view for community pharmacists", "Golwg darllen i fferyllwyr"),
        description=Bilingual(
            "Show recent hospital discharge medicines and allergy alerts in pharmacies.",
            "Dangos meddyginiaethau rhyddhau diweddar a rhybuddion alergedd mewn fferyllfeydd.",
        ),
        tags=("Patient safety", "Interoperability"),
        organisations=("National",),
    ),
    RoadmapItemSpec(
        key="optometry-referrals",
        placement="next",
        title=Bilingual("Optometry shared eye-care summary"),
        tags=("Data sharing",),
        organisations=("SBUHB", "HDUHB"),
    ),
    RoadmapItemSpec(
        key="audit-transparency",
        placement="later",
        title=Bilingual("Patient-facing record access log", "Cofnod mynediad i'r claf"),
        description=Bilingual(
            "Let citizens see which NHS Wales organisations viewed their shared record.",
            "Gadael i ddinasyddion weld pa sefydliadau GIG Cymru a edrychodd ar eu cofnod.",
        ),
        tags=("Cyber security", "Welsh language"),
        organisations=("National",),
    ),
    RoadmapItemSpec(
        key="english-border-exchange",
        placement="later",
        title=Bilingual("Cross-border NHS England summary exchange"),
        tags=("Interoperability", "Data sharing"),
        organisations=("BCUHB", "PTHB", "ABUHB"),
    ),
    RoadmapItemSpec(
        key="legacy-xml-broker",
        placement="later",
        title=Bilingual("Interim XML document broker"),
    ),
    RoadmapItemSpec(
        key="fhir-core-api",
        placement="delivered-this-year",
        title=Bilingual("FHIR R4 patient record gateway", "Porth cofnodion cleifion FHIR R4"),
        phase=Bilingual("Live", "Byw"),
        tags=("Interoperability", "Integration"),
        organisations=("National", "DHCW"),
    ),
    RoadmapItemSpec(
        key="billing-integration",
        placement="not-doing",
        title=Bilingual("Direct local-authority care invoicing"),
        description=Bilingual(
            "The shared care record carries clinical and care context only, not finance data."
        ),
    ),
)

_CHOOSE_PHARMACY_ITEMS: Final[tuple[RoadmapItemSpec, ...]] = (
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
    RoadmapItemSpec(
        key="emergency-medicines",
        placement="recently-delivered",
        title=Bilingual("Emergency medicine supply", "Cyflenwad meddyginiaethau brys"),
        phase=Bilingual("Live", "Byw"),
        tags=("Patient safety",),
        organisations=("National",),
    ),
)

_LINC_ITEMS: Final[tuple[RoadmapItemSpec, ...]] = (
    RoadmapItemSpec(
        key="microbiology-rollout",
        placement="recently-delivered",
        title=Bilingual("National microbiology reporting", "Adrodd microbioleg cenedlaethol"),
        phase=Bilingual("Live", "Byw"),
        tags=("Data sharing", "Patient safety"),
        organisations=("National", "PHW"),
    ),
    RoadmapItemSpec(
        key="blood-transfusion-lims",
        placement="now",
        title=Bilingual("Blood transfusion LIMS cut-over", "Trosi LIMS trallwyso gwaed"),
        description=Bilingual(
            "Move hospital blood banks onto the single national laboratory platform.",
            "Symud banciau gwaed ysbytai i'r un llwyfan labordy cenedlaethol.",
        ),
        phase=Bilingual("Rolling out", "Wrthi'n cael ei gyflwyno"),
        expected_outcome=Bilingual(
            "Full national blood-group and antibody history at every Welsh hospital.",
            "Hanes grŵp gwaed a gwrthgyrff cenedlaethol ym mhob ysbyty yng Nghymru.",
        ),
        tags=("Patient safety", "Integration"),
        organisations=("CAVUHB", "ABUHB", "BCUHB", "SBUHB"),
    ),
    RoadmapItemSpec(
        key="cellular-pathology",
        placement="now",
        title=Bilingual("Cellular pathology workflow", "Llif gwaith patholeg gellog"),
        phase=Bilingual("Beta", "Beta"),
        tags=("Clinical workflow",),
        organisations=("CAVUHB", "VUNHST"),
    ),
    RoadmapItemSpec(
        key="gp-order-comms",
        placement="next",
        title=Bilingual("Unified GP test requesting", "Gofynion profion meddyg teulu unedig"),
        description=Bilingual(
            "Standardise pathology test panels and electronic labels across Welsh GP practices.",
            "Safoni paneli profion patholeg a labeli electronig mewn practisau meddygon teulu.",
        ),
        tags=("Interoperability", "Clinical workflow"),
        organisations=("National",),
    ),
    RoadmapItemSpec(
        key="point-of-care-feeds",
        placement="later",
        title=Bilingual("Ward point-of-care analyser feeds"),
        tags=("Integration",),
        organisations=("CTMUHB", "HDUHB"),
    ),
    RoadmapItemSpec(
        key="biochemistry-go-live",
        placement="delivered-this-year",
        title=Bilingual("Biochemistry national LIMS", "LIMS biocemeg cenedlaethol"),
        phase=Bilingual("Live", "Byw"),
        tags=("Patient safety", "Data sharing"),
        organisations=("National",),
    ),
)

_EPMA_ITEMS: Final[tuple[RoadmapItemSpec, ...]] = (
    RoadmapItemSpec(
        key="inpatient-drug-charts",
        placement="recently-delivered",
        title=Bilingual("Digital inpatient medicines charts", "Siartiau meddyginiaethau digidol"),
        phase=Bilingual("Live", "Byw"),
        tags=("Patient safety", "Clinical workflow"),
        organisations=("SBUHB", "CAVUHB"),
    ),
    RoadmapItemSpec(
        key="antimicrobial-stewardship",
        placement="now",
        title=Bilingual("Antimicrobial review prompts", "Anogwyr adolygu gwrthficrobaidd"),
        description=Bilingual(
            "Prompt prescribers at 48 hours to review intravenous antibiotics and step down.",
            "Annog rhagnodwyr ar ôl 48 awr i adolygu gwrthfiotigau mewnwythiennol.",
        ),
        phase=Bilingual("Beta", "Beta"),
        tags=("Patient safety", "Clinical workflow"),
        organisations=("SBUHB", "BCUHB", "ABUHB"),
    ),
    RoadmapItemSpec(
        key="allergy-decision-support",
        placement="now",
        title=Bilingual("Real-time drug interaction alerts", "Rhybuddion rhyngweithio cyffuriau"),
        phase=Bilingual("Beta", "Beta"),
        expected_outcome=Bilingual(
            "Prevent prescribing errors at the bedside across every acute ward.",
            "Atal gwallau rhagnodi wrth ochr y gwely ar bob ward acíwt.",
        ),
        tags=("Patient safety",),
        organisations=("National",),
    ),
    RoadmapItemSpec(
        key="eps-primary-care",
        placement="next",
        title=Bilingual("Electronic Prescription Service", "Gwasanaeth Presgripsiynau Electronig"),
        description=Bilingual(
            "Send GP prescriptions electronically to the patient's nominated pharmacy.",
            "Anfon presgripsiynau meddyg teulu'n electronig i fferyllfa ddewisedig y claf.",
        ),
        phase=Bilingual("Rolling out", "Wrthi'n cael ei gyflwyno"),
        tags=("Interoperability", "Patient safety"),
        organisations=("National", "DHCW"),
    ),
    RoadmapItemSpec(
        key="paediatric-dosing",
        placement="next",
        title=Bilingual("Weight-based paediatric dosing calculators"),
        tags=("Patient safety",),
        organisations=("CAVUHB", "BCUHB"),
    ),
    RoadmapItemSpec(
        key="robot-dispensing",
        placement="later",
        title=Bilingual("Hospital pharmacy robot stock integration"),
        tags=("Integration",),
        organisations=("ABUHB", "CTMUHB"),
    ),
    RoadmapItemSpec(
        key="controlled-drugs-register",
        placement="later",
        title=Bilingual("Electronic controlled drugs register", "Cofrestr cyffuriau dan reolaeth"),
        tags=("Cyber security", "Patient safety"),
        organisations=("National",),
    ),
    RoadmapItemSpec(
        key="medicines-reconciliation",
        placement="delivered-this-year",
        title=Bilingual(
            "Admission medicines reconciliation", "Cymodi meddyginiaethau wrth dderbyn"
        ),
        phase=Bilingual("Live", "Byw"),
        tags=("Patient safety", "Data sharing"),
        organisations=("SBUHB", "HDUHB"),
    ),
    RoadmapItemSpec(
        key="retail-pos-till",
        placement="not-doing",
        title=Bilingual("Community pharmacy retail till integration"),
        description=Bilingual(
            "Commercial EPOS systems remain outside national NHS Wales medicines scope."
        ),
    ),
)

_CANCER_INFORMATICS_ITEMS: Final[tuple[RoadmapItemSpec, ...]] = (
    RoadmapItemSpec(
        key="scp-tracking",
        placement="recently-delivered",
        title=Bilingual("Single Cancer Pathway breach alerts", "Rhybuddion Llwybr Canser Sengl"),
        phase=Bilingual("Live", "Byw"),
        tags=("Patient safety", "Data sharing"),
        organisations=("National", "VUNHST", "P&I"),
    ),
    RoadmapItemSpec(
        key="mdt-outcomes",
        placement="now",
        title=Bilingual("Standardised MDT outcome recording", "Cofnodi canlyniadau MDT safonol"),
        description=Bilingual(
            "Capture structured tumour staging and treatment decisions during weekly MDT meetings.",
            "Cofnodi camau tiwmor a phenderfyniadau triniaeth yn strwythuredig mewn "
            "cyfarfodydd MDT.",
        ),
        phase=Bilingual("Beta", "Beta"),
        tags=("Clinical workflow", "Data sharing"),
        organisations=("VUNHST", "CAVUHB", "SBUHB", "BCUHB"),
    ),
    RoadmapItemSpec(
        key="pathology-auto-coding",
        placement="now",
        title=Bilingual("Automated SNOMED pathology coding", "Codio patholeg SNOMED awtomatig"),
        phase=Bilingual("Alpha", "Alffa"),
        tags=("Interoperability", "Integration"),
        organisations=("National", "PHW"),
    ),
    RoadmapItemSpec(
        key="sact-outcomes-dashboard",
        placement="next",
        title=Bilingual("National SACT outcomes dashboard", "Dangosfwrdd canlyniadau SACT"),
        tags=("Data sharing",),
        organisations=("VUNHST", "PHW", "DHCW"),
    ),
    RoadmapItemSpec(
        key="proms-collection",
        placement="next",
        title=Bilingual(
            "Patient-reported cancer outcomes", "Canlyniadau canser a adroddir gan gleifion"
        ),
        tags=("Welsh language", "Accessibility"),
        organisations=("National", "VUNHST"),
    ),
    RoadmapItemSpec(
        key="radiotherapy-registry",
        placement="later",
        title=Bilingual("All-Wales radiotherapy dosage archive"),
        tags=("Data sharing", "Cyber security"),
        organisations=("VUNHST", "BCUHB", "SBUHB"),
    ),
    RoadmapItemSpec(
        key="wcisu-feed",
        placement="delivered-this-year",
        title=Bilingual("Automated WCISU cancer registry feed", "Porthiant awtomatig WCISU"),
        phase=Bilingual("Live", "Byw"),
        tags=("Data sharing", "Integration"),
        organisations=("PHW", "DHCW"),
    ),
    RoadmapItemSpec(
        key="private-trial-crm",
        placement="not-doing",
        title=Bilingual("Commercial pharma trial recruitment portal"),
    ),
)

_POPULATION_HEALTH_ITEMS: Final[tuple[RoadmapItemSpec, ...]] = (
    RoadmapItemSpec(
        key="winter-pressures-board",
        placement="recently-delivered",
        title=Bilingual("Winter respiratory surveillance feed", "Gwyliadwriaeth anadlol y gaeaf"),
        phase=Bilingual("Live", "Byw"),
        tags=("Data sharing",),
        organisations=("PHW", "DHCW"),
    ),
    RoadmapItemSpec(
        key="frailty-stratification",
        placement="now",
        title=Bilingual(
            "Primary care frailty risk stratification", "Haenu risg breuder mewn gofal sylfaenol"
        ),
        description=Bilingual(
            "Help GP clusters identify older adults who benefit from proactive community support.",
            "Helpu clystyrau meddygon teulu i nodi oedolion hŷn sydd angen cymorth rhagweithiol.",
        ),
        phase=Bilingual("Alpha", "Alffa"),
        tags=("Data sharing", "Clinical workflow"),
        organisations=("National", "PHW"),
    ),
    RoadmapItemSpec(
        key="vaccination-equity",
        placement="next",
        title=Bilingual("Immunisation uptake equity maps", "Mapiau tegwch brechu"),
        tags=("Accessibility", "Data sharing"),
        organisations=("PHW", "ABUHB", "CTMUHB"),
    ),
    RoadmapItemSpec(
        key="air-quality-linkage",
        placement="later",
        title=Bilingual("Environmental and respiratory data linkage"),
        tags=("Data sharing",),
        organisations=("PHW",),
    ),
    RoadmapItemSpec(
        key="deidentified-sandpit",
        placement="delivered-this-year",
        title=Bilingual("Governed de-identified analytics sandpit", "Man profi dadansoddeg di-enw"),
        phase=Bilingual("Live", "Byw"),
        tags=("Cyber security", "Data sharing"),
        organisations=("DHCW", "HEIW"),
    ),
)

_GP_SYSTEMS_ITEMS: Final[tuple[RoadmapItemSpec, ...]] = (
    RoadmapItemSpec(
        key="cloud-gp-hosting",
        placement="recently-delivered",
        title=Bilingual(
            "Cloud-hosted GP clinical record", "Cofnod clinigol meddyg teulu yn y cwmwl"
        ),
        phase=Bilingual("Live", "Byw"),
        tags=("Cyber security", "Integration"),
        organisations=("National", "DHCW"),
    ),
    RoadmapItemSpec(
        key="gp2gp-welsh-transfers",
        placement="now",
        title=Bilingual(
            "Faster GP2GP record transfers", "Trosglwyddo cofnodion GP2GP yn gyflymach"
        ),
        description=Bilingual(
            "Move full coded GP records and attachments automatically when patients change "
            "practice.",
            "Symud cofnodion meddyg teulu llawn yn awtomatig pan fydd claf yn newid practis.",
        ),
        phase=Bilingual("Beta", "Beta"),
        tags=("Interoperability", "Patient safety"),
        organisations=("National",),
    ),
    RoadmapItemSpec(
        key="document-workflow-ai",
        placement="now",
        title=Bilingual("Structured clinic letter coding aid", "Cymorth codio llythyrau clinig"),
        phase=Bilingual("Alpha", "Alffa"),
        tags=("Clinical workflow",),
        organisations=("ABUHB", "CAVUHB", "PTHB"),
    ),
    RoadmapItemSpec(
        key="cluster-shared-rota",
        placement="next",
        title=Bilingual("Cluster extended-hours booking hub", "Hyb trefnu oriau estynedig clwstwr"),
        tags=("Outpatients", "Integration"),
        organisations=("BCUHB", "HDUHB", "SBUHB"),
    ),
    RoadmapItemSpec(
        key="home-visit-mobile",
        placement="later",
        title=Bilingual("Offline mobile GP home-visit app"),
        tags=("Mobile first", "Welsh language"),
        organisations=("PTHB", "HDUHB"),
    ),
    RoadmapItemSpec(
        key="snomed-ct-migration",
        placement="delivered-this-year",
        title=Bilingual("Read-to-SNOMED CT terminology cut-over", "Trosi terminoleg i SNOMED CT"),
        phase=Bilingual("Live", "Byw"),
        tags=("Interoperability",),
        organisations=("National", "DHCW"),
    ),
    RoadmapItemSpec(
        key="practice-payroll",
        placement="not-doing",
        title=Bilingual("GP practice HR and payroll suite"),
    ),
)

_PHARMACY_REFERRALS_ITEMS: Final[tuple[RoadmapItemSpec, ...]] = (
    RoadmapItemSpec(
        key="nhs111-referral-inbox",
        placement="now",
        title=Bilingual("NHS 111 to pharmacy triage inbox", "Blwch derbyn atgyfeiriadau GIG 111"),
        description=Bilingual(
            "Route low-acuity NHS 111 calls straight to local community pharmacists.",
            "Cyfeirio galwadau GIG 111 syml yn syth at fferyllwyr cymunedol lleol.",
        ),
        phase=Bilingual("Beta", "Beta"),
        tags=("Clinical workflow", "Interoperability"),
        organisations=("National", "WAST"),
    ),
    RoadmapItemSpec(
        key="gp-triage-redirect",
        placement="now",
        title=Bilingual(
            "Same-day GP receptionist redirect", "Ailgyfeirio'r un diwrnod o'r feddygfa"
        ),
        phase=Bilingual("Alpha", "Alffa"),
        tags=("Outpatients",),
        organisations=("CAVUHB", "CTMUHB"),
    ),
    RoadmapItemSpec(
        key="outcome-writeback",
        placement="next",
        title=Bilingual(
            "Automated consultation write-back to GP", "Ysgrifennu'n ôl at y meddyg teulu"
        ),
        tags=("Data sharing", "Patient safety"),
        organisations=("National",),
    ),
    RoadmapItemSpec(
        key="dental-urgent-redirect",
        placement="later",
        title=Bilingual("Urgent dental triage referral pilot"),
        tags=("Clinical workflow",),
        organisations=("SBUHB", "ABUHB"),
    ),
)

_URGENT_CARE_ITEMS: Final[tuple[RoadmapItemSpec, ...]] = (
    RoadmapItemSpec(
        key="ambulance-pre-alert",
        placement="recently-delivered",
        title=Bilingual(
            "Electronic ambulance pre-alerts to ED",
            "Rhybuddion ambiwlans electronig i'r adran frys",
        ),
        phase=Bilingual("Live", "Byw"),
        tags=("Patient safety", "Integration"),
        organisations=("National", "WAST"),
    ),
    RoadmapItemSpec(
        key="ed-live-queue",
        placement="now",
        title=Bilingual("Live ED and MIU wait-time feed", "Porthiant amseroedd aros brys byw"),
        description=Bilingual(
            "Publish verified emergency department and minor injury wait indicators every "
            "15 minutes.",
            "Cyhoeddi dangosyddion aros adrannau brys a mân anafiadau bob 15 munud.",
        ),
        phase=Bilingual("Beta", "Beta"),
        tags=("Accessibility", "Welsh language", "Data sharing"),
        organisations=("National", "WAST", "P&I"),
    ),
    RoadmapItemSpec(
        key="handover-timer",
        placement="now",
        title=Bilingual("Ambulance-to-ED digital handover record", "Cofnod trosglwyddo digidol"),
        phase=Bilingual("Rolling out", "Wrthi'n cael ei gyflwyno"),
        expected_outcome=Bilingual(
            "Faster clinical handovers with zero re-keyed observations.",
            "Trosglwyddiadau clinigol cyflymach heb ail-deipio arsylwadau.",
        ),
        tags=("Patient safety", "Clinical workflow", "Mobile first"),
        organisations=("WAST", "CAVUHB", "ABUHB", "SBUHB"),
    ),
    RoadmapItemSpec(
        key="same-day-emergency",
        placement="next",
        title=Bilingual(
            "Same-Day Emergency Care direct booking", "Trefnu Gofal Brys yr Un Diwrnod"
        ),
        tags=("Clinical workflow", "Outpatients"),
        organisations=("BCUHB", "CTMUHB", "HDUHB"),
    ),
    RoadmapItemSpec(
        key="major-incident-board",
        placement="later",
        title=Bilingual("All-Wales major incident casualty tracker"),
        tags=("Patient safety", "Cyber security"),
        organisations=("National", "WAST", "DHCW"),
    ),
    RoadmapItemSpec(
        key="nhs111-directory",
        placement="delivered-this-year",
        title=Bilingual(
            "National Directory of Services v2", "Cyfeiriadur Gwasanaethau Cenedlaethol v2"
        ),
        phase=Bilingual("Live", "Byw"),
        tags=("Data sharing", "Welsh language"),
        organisations=("National", "WAST"),
    ),
)

_NURSING_CARE_RECORD_ITEMS: Final[tuple[RoadmapItemSpec, ...]] = (
    RoadmapItemSpec(
        key="electronic-observations",
        placement="now",
        title=Bilingual(
            "Electronic observations on every ward", "Arsylwadau electronig ar bob ward"
        ),
        phase=Bilingual("Beta", "Beta"),
        tags=("Patient safety",),
        organisations=("BCUHB", "CTMUHB"),
    ),
    RoadmapItemSpec(
        key="wound-assessments",
        placement="next",
        title=Bilingual("Wound care assessments", "Asesiadau gofal clwyfau"),
    ),
)

_WELSH_PAS_ITEMS: Final[tuple[RoadmapItemSpec, ...]] = (
    RoadmapItemSpec(
        key="single-patient-index",
        placement="delivered-this-year",
        title=Bilingual("One patient index for Wales", "Un mynegai cleifion i Gymru"),
        tags=("Legacy migration",),
        organisations=("National",),
    ),
    RoadmapItemSpec(
        key="pas-archive-export",
        placement="recently-delivered",
        title=Bilingual("Historic PAS referral archive export"),
        tags=("Legacy migration", "Data sharing"),
        organisations=("CAVUHB", "ABUHB"),
    ),
)


DHCW_ROADMAPS: Final = TenantRoadmapsSpec(
    roadmaps=(
        # 1. Published & up-to-date (3 snapshots, 2 publications) + Nia's private scratch.
        RoadmapSpec(
            slug="nhs-wales-app",
            short_name="NHS Wales App",
            title=Bilingual("NHS Wales App", "Ap GIG Cymru"),
            family="Digital Services for the Public",
            category="Public Health & Apps",
            status_label=Bilingual("Beta", "Beta"),
            product_lead="Ffion Morgan",
            last_updated=date(2024, 10, 14),
            vision=Bilingual(
                "Everyone in Wales can manage their health from their phone.",
                "Gall pawb yng Nghymru reoli eu hiechyd o'u ffôn.",
            ),
            service_description=Bilingual(
                "The national app for booking, prescriptions and records.",
                "Yr ap cenedlaethol ar gyfer apwyntiadau, presgripsiynau a chofnodion.",
            ),
            items=_NHS_APP_INITIAL_ITEMS,
            events=(
                SaveEvent(
                    persona_key="multi_tenant_member",
                    label="v2",
                    note="Added test results and wearable items ahead of autumn publication",
                    roadmap=RoadmapMetadataEdit(
                        status_label=Bilingual("Live", "Byw"),
                        last_updated=date(2024, 11, 18),
                    ),
                    updated_items=(
                        RoadmapItemEdit(
                            key="repeat-prescriptions",
                            phase=Bilingual("Live", "Byw"),
                            expected_outcome=Bilingual(
                                "Fewer phone calls to practices for routine medicines.",
                                "Llai o alwadau ffôn i bractisau am feddyginiaethau arferol.",
                            ),
                        ),
                    ),
                    added_items=_NHS_APP_V2_ITEMS,
                ),
                PublishEvent(
                    persona_key="dhcw_admin_primary",
                    note="Published autumn NHS Wales App roadmap release",
                ),
                SaveEvent(
                    persona_key="dhcw_product_lead",
                    label="v3",
                    note="Refined GP appointment details and recorded video consultations decision",
                    roadmap=RoadmapMetadataEdit(last_updated=date(2024, 12, 2)),
                    updated_items=(
                        RoadmapItemEdit(
                            key="book-gp-appointments",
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
                    ),
                    added_items=_NHS_APP_V3_ITEMS,
                ),
                PublishEvent(
                    persona_key="dhcw_product_lead",
                    note="Published December update with GP booking details",
                ),
            ),
        ),
        # 2. Published with unpublished shared-draft changes + TWO independent co-lead scratches.
        RoadmapSpec(
            slug="patient-messaging",
            short_name="Patient Messaging",
            title=Bilingual("Patient Messaging", "Negeseuon Cleifion"),
            family="Digital Services for the Public",
            category="Public Health & Apps",
            status_label=Bilingual("Beta", "Beta"),
            product_lead="Citizen Services team",
            last_updated=date(2024, 11, 4),
            vision=Bilingual(
                "Timely bilingual NHS messages on the channel each person prefers.",
                "Negeseuon GIG dwyieithog amserol ar y sianel mae pob person yn ei dewis.",
            ),
            service_description=Bilingual(
                "National notification service for appointment reminders and screening invites.",
                "Gwasanaeth hysbysu cenedlaethol ar gyfer atgoffa am apwyntiadau a sgrinio.",
            ),
            items=_PATIENT_MESSAGING_ITEMS,
            events=(
                SaveEvent(
                    persona_key="dhcw_product_lead_data",
                    label="v2",
                    note="Removed legacy pager bridge and promoted two-way replies",
                    roadmap=RoadmapMetadataEdit(last_updated=date(2024, 11, 20)),
                    removed_items=("legacy-pager-bridge",),
                ),
                PublishEvent(
                    persona_key="dhcw_product_lead_data",
                    note="Initial public release of Patient Messaging roadmap",
                ),
                SaveEvent(
                    persona_key="cross_trust_lead",
                    label="v3",
                    note="Moved screening invites into Now and added Welsh post-clinic feedback",
                    roadmap=RoadmapMetadataEdit(last_updated=date(2024, 12, 12)),
                    updated_items=(
                        RoadmapItemEdit(
                            key="screening-invites",
                            placement="now",
                            phase=Bilingual("Beta", "Beta"),
                        ),
                    ),
                    added_items=(
                        RoadmapItemSpec(
                            key="post-clinic-feedback",
                            placement="later",
                            title=Bilingual(
                                "Post-appointment feedback prompts",
                                "Cais am adborth ar ôl apwyntiad",
                            ),
                            tags=("Welsh language", "Outpatients"),
                            organisations=("National",),
                        ),
                    ),
                ),
                SaveEvent(
                    persona_key="dhcw_product_lead_data",
                    note="Reordered Now items for January board review",
                    roadmap=RoadmapMetadataEdit(last_updated=date(2025, 1, 9)),
                    reordered_placements=(("now", ("screening-invites", "clinic-reminders")),),
                ),
            ),
        ),
        # 3. Never published + private scratch, created directly by a Product Lead.
        RoadmapSpec(
            slug="digital-appointment-booking",
            short_name="Appointment Booking",
            title=Bilingual(
                "Outpatient Appointment Booking", "Trefnu Apwyntiadau Cleifion Allanol"
            ),
            created_by="dhcw_product_lead_data",
            family="Digital Services for the Public",
            category="Hospital & Specialist Care",
            status_label=Bilingual("Alpha", "Alffa"),
            product_lead="Outpatients programme",
            last_updated=date(2024, 12, 16),
            vision=Bilingual(
                "Patients choose outpatient times online without phone queues.",
                "Cleifion yn dewis amseroedd cleifion allanol ar-lein heb giwiau ffôn.",
            ),
            items=_APPOINTMENT_BOOKING_ITEMS,
            events=(
                SaveEvent(
                    persona_key="dhcw_product_lead_data",
                    note="Added GP referral attachment preview ahead of discovery sign-off",
                    roadmap=RoadmapMetadataEdit(last_updated=date(2025, 1, 6)),
                    added_items=(
                        RoadmapItemSpec(
                            key="referral-letter-preview",
                            placement="next",
                            title=Bilingual(
                                "Show referral reason before booking",
                                "Dangos rheswm yr atgyfeiriad cyn trefnu",
                            ),
                            tags=("Accessibility", "Outpatients"),
                            organisations=("CAVUHB", "ABUHB"),
                        ),
                    ),
                ),
            ),
        ),
        # 4. Published & up-to-date, 0 leads, 2 items (4 empty placements for roadmap-rights.spec).
        RoadmapSpec(
            slug="welsh-nursing-care-record",
            short_name="Nursing Care Record",
            title=Bilingual("Welsh Nursing Care Record", "Cofnod Gofal Nyrsio Cymru"),
            family="Single Record",
            category="Hospital & Specialist Care",
            status_label=Bilingual("Beta", "Beta"),
            product_lead="Owain Davies",
            vision=Bilingual("One nursing record for every ward in Wales."),
            items=_NURSING_CARE_RECORD_ITEMS,
            events=(
                SaveEvent(
                    persona_key="dhcw_admin_primary",
                    note="Updated ward observations rollout phase",
                    roadmap=RoadmapMetadataEdit(
                        status_label=Bilingual("Rolling out", "Wrthi'n cael ei gyflwyno")
                    ),
                    updated_items=(
                        RoadmapItemEdit(
                            key="electronic-observations",
                            phase=Bilingual("Rolling out", "Wrthi'n cael ei gyflwyno"),
                        ),
                    ),
                ),
                PublishEvent(
                    persona_key="dhcw_admin_primary",
                    note="Published updated nursing care record rollout status",
                ),
            ),
        ),
        # 5. Published, rolled back to an earlier snapshot (`v2`) with newer draft `v4` ahead.
        RoadmapSpec(
            slug="welsh-clinical-portal",
            short_name="Clinical Portal",
            title=Bilingual("Welsh Clinical Portal"),
            family="Single Record",
            category="GP & Community Services",
            status_label=Bilingual("Live", "Byw"),
            product_lead="Clinical Portal service team",
            last_updated=date(2024, 10, 22),
            vision=Bilingual(
                "One clinical desktop for hospital and community clinicians in Wales."
            ),
            items=_CLINICAL_PORTAL_ITEMS,
            events=(
                PublishEvent(
                    persona_key="dhcw_product_lead_clinical",
                    snapshot_label="initial",
                    note="Published baseline Clinical Portal roadmap",
                ),
                SaveEvent(
                    persona_key="dhcw_product_lead_clinical",
                    label="q4-release",
                    note="Added cardiology ECG attachment viewer",
                    roadmap=RoadmapMetadataEdit(last_updated=date(2024, 11, 26)),
                    added_items=(
                        RoadmapItemSpec(
                            key="ecg-viewer",
                            placement="next",
                            title=Bilingual("12-lead ECG waveform viewer"),
                            tags=("Clinical workflow", "Patient safety"),
                            organisations=("CAVUHB", "SBUHB", "ABUHB"),
                        ),
                    ),
                ),
                PublishEvent(
                    persona_key="dhcw_product_lead_clinical",
                    note="Published Q4 Clinical Portal release",
                ),
                SaveEvent(
                    persona_key="cross_trust_lead",
                    label="winter-draft",
                    note="Drafted experimental maternity summary dates pending clinical sign-off",
                    roadmap=RoadmapMetadataEdit(last_updated=date(2024, 12, 18)),
                    updated_items=(
                        RoadmapItemEdit(
                            key="maternity-summary",
                            placement="now",
                            phase=Bilingual("Alpha", "Alffa"),
                        ),
                    ),
                ),
                PublishEvent(
                    persona_key="dhcw_admin_primary",
                    note="Published winter draft briefly",
                ),
                # Roll back publication to `q4-release`, keeping `winter-draft` & later edits.
                PublishEvent(
                    persona_key="dhcw_admin_primary",
                    snapshot_label="q4-release",
                    note="Reverted public roadmap to Q4 release pending maternity sign-off",
                ),
                SaveEvent(
                    persona_key="dhcw_product_lead_clinical",
                    note="Added Welsh clinical inbox filter to draft after rollback",
                    roadmap=RoadmapMetadataEdit(last_updated=date(2025, 1, 10)),
                    added_items=(
                        RoadmapItemSpec(
                            key="specialty-inbox-filter",
                            placement="later",
                            title=Bilingual("Filter clinical inbox by specialty"),
                            tags=("Clinical workflow",),
                            organisations=("National",),
                        ),
                    ),
                ),
            ),
        ),
        # 6. Published with unpublished shared-draft changes + Bryn's private scratch (5 snapshots).
        RoadmapSpec(
            slug="shared-care-record",
            short_name="Shared Care Record",
            title=Bilingual("Shared Care Record", "Cofnod Gofal a Rennir"),
            family="Single Record",
            category="National Systems & Data",
            status_label=Bilingual("Beta", "Beta"),
            product_lead="Single Record programme",
            last_updated=date(2024, 10, 8),
            vision=Bilingual(
                "Authorised health and social care staff see the right context at the point "
                "of care.",
                "Staff iechyd a gofal cymdeithasol awdurdodedig yn gweld y cyd-destun cywir.",
            ),
            service_description=Bilingual(
                "Links hospital, GP, ambulance and local-authority social care summaries.",
                "Yn cysylltu crynodebau ysbyty, meddyg teulu, ambiwlans a gofal cymdeithasol.",
            ),
            items=_SHARED_CARE_RECORD_ITEMS,
            events=(
                SaveEvent(
                    persona_key="dhcw_product_lead_clinical",
                    label="v2",
                    note="Retired interim XML broker after FHIR R4 gateway cut-over",
                    roadmap=RoadmapMetadataEdit(last_updated=date(2024, 11, 5)),
                    removed_items=("legacy-xml-broker",),
                ),
                PublishEvent(
                    persona_key="dhcw_product_lead_clinical",
                    note="Published November Shared Care Record roadmap",
                ),
                SaveEvent(
                    persona_key="dhcw_product_lead_clinical",
                    label="v3",
                    note="Moved community pharmacy view into Now and updated ReSPECT status",
                    roadmap=RoadmapMetadataEdit(
                        status_label=Bilingual("Live", "Byw"),
                        last_updated=date(2024, 12, 3),
                    ),
                    updated_items=(
                        RoadmapItemEdit(
                            key="community-pharmacy-view",
                            placement="now",
                            phase=Bilingual("Alpha", "Alffa"),
                        ),
                        RoadmapItemEdit(
                            key="respect-plans",
                            phase=Bilingual("Rolling out", "Wrthi'n cael ei gyflwyno"),
                        ),
                    ),
                ),
                PublishEvent(
                    persona_key="dhcw_admin_secondary",
                    note="Published December Shared Care Record update",
                ),
                SaveEvent(
                    persona_key="dhcw_product_lead_clinical",
                    note="Drafted hospice palliative care feed for Q1 governance review",
                    roadmap=RoadmapMetadataEdit(last_updated=date(2025, 1, 11)),
                    added_items=(
                        RoadmapItemSpec(
                            key="hospice-palliative-feed",
                            placement="next",
                            title=Bilingual(
                                "Hospice palliative care summaries",
                                "Crynodebau gofal lliniarol hosbis",
                            ),
                            description=Bilingual(
                                "Share key palliative care notes between hospices and urgent care.",
                                "Rhannu nodiadau gofal lliniarol allweddol rhwng hosbisau a "
                                "gofal brys.",
                            ),
                            tags=("Patient safety", "Data sharing"),
                            organisations=("National", "VUNHST", "WAST"),
                        ),
                    ),
                ),
            ),
        ),
        # 7. Never published (3 snapshots with notes), led by Lowri alone (roadmap-rights.spec).
        RoadmapSpec(
            slug="choose-pharmacy",
            short_name="Choose Pharmacy",
            title=Bilingual("Choose Pharmacy", "Dewis Fferyllfa"),
            family="Medicines & Diagnostics",
            category="GP & Community Services",
            last_updated=date(2024, 11, 18),
            product_lead="Community Pharmacy Digital team",
            vision=Bilingual(
                "Every community pharmacy in Wales supports safe clinical consultations.",
                "Pob fferyllfa gymunedol yng Nghymru yn cefnogi ymgynghoriadau clinigol diogel.",
            ),
            items=_CHOOSE_PHARMACY_ITEMS,
            events=(
                SaveEvent(
                    persona_key="dhcw_product_lead",
                    note="Added contraception service and updated common ailments outcome",
                    roadmap=RoadmapMetadataEdit(
                        status_label=Bilingual("In discovery", "Yn y cyfnod darganfod"),
                        last_updated=date(2024, 12, 10),
                    ),
                    updated_items=(
                        RoadmapItemEdit(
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
                    added_items=(
                        RoadmapItemSpec(
                            key="contraception",
                            placement="now",
                            title=Bilingual(
                                "Contraception in community pharmacies",
                                "Atal cenhedlu mewn fferyllfeydd cymunedol",
                            ),
                            tags=("Data sharing",),
                            organisations=("ABUHB",),
                        ),
                    ),
                ),
                SaveEvent(
                    persona_key="dhcw_product_lead",
                    note="Added sore-throat test-and-treat and discharge medicines follow-up",
                    roadmap=RoadmapMetadataEdit(last_updated=date(2025, 1, 14)),
                    added_items=(
                        RoadmapItemSpec(
                            key="sore-throat-test",
                            placement="next",
                            title=Bilingual(
                                "Sore throat test-and-treat recording",
                                "Cofnodi profion a thriniaeth dolur gwddf",
                            ),
                            tags=("Clinical workflow", "Patient safety"),
                            organisations=("National",),
                        ),
                        RoadmapItemSpec(
                            key="discharge-medicines-review",
                            placement="later",
                            title=Bilingual(
                                "Hospital discharge medicines review alerts",
                                "Rhybuddion adolygu meddyginiaethau ar ôl rhyddhau",
                            ),
                            tags=("Patient safety", "Interoperability"),
                            organisations=("CAVUHB", "SBUHB", "BCUHB"),
                        ),
                    ),
                ),
            ),
        ),
        # 8. Published with unpublished shared-draft changes (no scratch); ended lead Nia.
        RoadmapSpec(
            slug="laboratory-information-network",
            short_name="LINC",
            title=Bilingual("Laboratory Information Network", "Rhwydwaith Gwybodaeth Labordai"),
            family="Medicines & Diagnostics",
            category="Tests, Scans & Results",
            status_label=Bilingual("Rolling out", "Wrthi'n cael ei gyflwyno"),
            product_lead="Diagnostics programme",
            last_updated=date(2024, 11, 22),
            service_description=Bilingual(
                "Results from every laboratory in Wales.",
                "Canlyniadau o bob labordy yng Nghymru.",
            ),
            items=_LINC_ITEMS,
            events=(
                PublishEvent(
                    persona_key="dhcw_admin_primary",
                    note="Published November LINC deployment plan",
                ),
                SaveEvent(
                    persona_key="dhcw_product_lead_clinical",
                    note="Added digital specimen tracking draft ahead of board sign-off",
                    roadmap=RoadmapMetadataEdit(last_updated=date(2025, 1, 8)),
                    added_items=(
                        RoadmapItemSpec(
                            key="specimen-barcode-tracking",
                            placement="next",
                            title=Bilingual(
                                "End-to-end sample barcode tracking",
                                "Olrhain cod bar samplau o'r dechrau i'r diwedd",
                            ),
                            tags=("Patient safety", "Clinical workflow"),
                            organisations=("National",),
                        ),
                    ),
                ),
            ),
        ),
        # 9. Previously published, now unpublished + Bryn's private scratch.
        RoadmapSpec(
            slug="electronic-prescribing",
            short_name="ePMA",
            title=Bilingual(
                "Electronic Prescribing and Medicines Administration",
                "Rhagnodi a Gweinyddu Meddyginiaethau Electronig",
            ),
            family="Medicines & Diagnostics",
            category="Hospital & Specialist Care",
            status_label=Bilingual("Rolling out", "Wrthi'n cael ei gyflwyno"),
            product_lead="ePMA national team",
            last_updated=date(2024, 11, 15),
            vision=Bilingual(
                "Paper-free prescribing across every Welsh hospital ward and GP practice.",
                "Rhagnodi heb bapur ar bob ward ysbyty a phractis meddyg teulu yng Nghymru.",
            ),
            items=_EPMA_ITEMS,
            events=(
                PublishEvent(
                    persona_key="dhcw_product_lead_clinical",
                    note="Published initial ePMA rollout roadmap",
                ),
                SaveEvent(
                    persona_key="multi_tenant_member",
                    note="Refined EPS primary care timeline with health board leads",
                    roadmap=RoadmapMetadataEdit(last_updated=date(2024, 12, 19)),
                    updated_items=(
                        RoadmapItemEdit(
                            key="eps-primary-care",
                            placement="now",
                            phase=Bilingual("Rolling out", "Wrthi'n cael ei gyflwyno"),
                        ),
                    ),
                ),
                UnpublishEvent(
                    persona_key="dhcw_admin_primary",
                    note="Temporarily unpublished while acute trust rollout dates are re-baselined",
                ),
            ),
        ),
        # 10. Published & up-to-date (3 snapshots, 2 publications).
        RoadmapSpec(
            slug="cancer-informatics",
            short_name="Cancer Informatics",
            title=Bilingual("Cancer Informatics Platform", "Llwyfan Gwybodeg Canser"),
            family="Data & Analytics",
            category="Tests, Scans & Results",
            status_label=Bilingual("Live", "Byw"),
            product_lead="Cancer data team",
            last_updated=date(2024, 11, 1),
            vision=Bilingual(
                "Joined-up cancer data supporting faster diagnosis and better outcomes.",
                "Data canser cysylltiedig i gefnogi diagnosis cyflymach a chanlyniadau gwell.",
            ),
            items=_CANCER_INFORMATICS_ITEMS,
            events=(
                PublishEvent(
                    persona_key="dhcw_product_lead_data",
                    note="Published Q3 Cancer Informatics roadmap",
                ),
                SaveEvent(
                    persona_key="dhcw_product_lead_data",
                    note="Updated MDT outcomes rollout across all health boards",
                    roadmap=RoadmapMetadataEdit(last_updated=date(2024, 12, 11)),
                    updated_items=(
                        RoadmapItemEdit(
                            key="mdt-outcomes",
                            phase=Bilingual("Rolling out", "Wrthi'n cael ei gyflwyno"),
                        ),
                    ),
                ),
                PublishEvent(
                    persona_key="dhcw_product_lead_data",
                    note="Published December Cancer Informatics update",
                ),
            ),
        ),
        # 11. Previously published, now unpublished, 0 assigned leads + Rhiannon (Admin) scratch.
        RoadmapSpec(
            slug="population-health-analytics",
            short_name="Population Health",
            title=Bilingual("Population Health Analytics", "Dadansoddeg Iechyd y Boblogaeth"),
            family="Data & Analytics",
            category="National Systems & Data",
            status_label=Bilingual("Beta", "Beta"),
            product_lead="National Analytics team",
            last_updated=date(2024, 11, 12),
            items=_POPULATION_HEALTH_ITEMS,
            events=(
                PublishEvent(
                    persona_key="dhcw_admin_primary",
                    note="Published initial Population Health Analytics roadmap",
                ),
                SaveEvent(
                    persona_key="dhcw_admin_secondary",
                    note="Added diabetes prevention cohort item",
                    roadmap=RoadmapMetadataEdit(last_updated=date(2024, 12, 20)),
                    added_items=(
                        RoadmapItemSpec(
                            key="diabetes-prevention-cohort",
                            placement="next",
                            title=Bilingual(
                                "All-Wales diabetes prevention cohort",
                                "Carfan atal diabetes Cymru gyfan",
                            ),
                            tags=("Data sharing",),
                            organisations=("National", "PHW"),
                        ),
                    ),
                ),
                UnpublishEvent(
                    persona_key="dhcw_admin_primary",
                    note="Paused publication while PHW governance review completes",
                ),
            ),
        ),
        # 12. Published with unpublished shared-draft changes (4 snapshots, 2 publications).
        RoadmapSpec(
            slug="gp-clinical-systems",
            short_name="GP Systems",
            title=Bilingual(
                "GP Clinical Systems Modernisation",
                "Moderneiddio Systemau Clinigol Meddygon Teulu",
            ),
            family="Primary & Community Care",
            category="GP & Community Services",
            status_label=Bilingual("Live", "Byw"),
            product_lead="Primary Care Systems team",
            last_updated=date(2024, 10, 28),
            items=_GP_SYSTEMS_ITEMS,
            events=(
                PublishEvent(
                    persona_key="cross_trust_lead",
                    note="Published autumn GP Systems roadmap",
                ),
                SaveEvent(
                    persona_key="cross_trust_lead",
                    note="Updated GP2GP transfer rollout to Live",
                    roadmap=RoadmapMetadataEdit(last_updated=date(2024, 12, 4)),
                    updated_items=(
                        RoadmapItemEdit(
                            key="gp2gp-welsh-transfers",
                            phase=Bilingual("Live", "Byw"),
                        ),
                    ),
                ),
                PublishEvent(
                    persona_key="cross_trust_lead",
                    note="Published December GP2GP milestone",
                ),
                SaveEvent(
                    persona_key="cross_trust_lead",
                    note="Drafted voice-dictation accessibility spike for next quarter",
                    roadmap=RoadmapMetadataEdit(last_updated=date(2025, 1, 7)),
                    added_items=(
                        RoadmapItemSpec(
                            key="bilingual-dictation-spike",
                            placement="later",
                            title=Bilingual(
                                "Bilingual clinical dictation evaluation",
                                "Gwerthuso arddywediad clinigol dwyieithog",
                            ),
                            tags=("Welsh language", "Accessibility"),
                            organisations=("National",),
                        ),
                    ),
                ),
            ),
        ),
        # 13. Never published, clean, created by a person, 0 assigned leads.
        RoadmapSpec(
            slug="community-pharmacy-referrals",
            short_name="Pharmacy Referrals",
            title=Bilingual("Community Pharmacy Referrals", "Atgyfeiriadau Fferyllfeydd Cymunedol"),
            created_by="dhcw_admin_secondary",
            family="Primary & Community Care",
            category="GP & Community Services",
            status_label=Bilingual("Discovery", "Darganfod"),
            last_updated=date(2024, 12, 9),
            items=_PHARMACY_REFERRALS_ITEMS,
            events=(
                SaveEvent(
                    persona_key="dhcw_admin_secondary",
                    note="Added optometry triage link from initial discovery workshop",
                    roadmap=RoadmapMetadataEdit(last_updated=date(2025, 1, 3)),
                    added_items=(
                        RoadmapItemSpec(
                            key="optometry-triage-link",
                            placement="later",
                            title=Bilingual(
                                "Minor eye conditions pharmacy handoff",
                                "Trosglwyddo cyflyrau llygaid mân i fferyllfeydd",
                            ),
                            tags=("Clinical workflow",),
                            organisations=("HDUHB", "PTHB"),
                        ),
                    ),
                ),
            ),
        ),
        # 14. Published & up-to-date + Gareth (Admin) private scratch.
        RoadmapSpec(
            slug="urgent-care-triage",
            short_name="Urgent Care Triage",
            title=Bilingual("Urgent Care Triage & Handover", "Brysbennu a Throsglwyddo Gofal Brys"),
            family="Urgent & Clinical Platforms",
            category="Urgent & Emergency Care",
            status_label=Bilingual("Live", "Byw"),
            product_lead="Urgent Care Digital team",
            last_updated=date(2024, 11, 29),
            vision=Bilingual(
                "Seamless clinical information from NHS 111 and ambulance crews into emergency "
                "departments.",
                "Gwybodaeth glinigol ddi-dor o GIG 111 ac ambiwlans i adrannau brys.",
            ),
            items=_URGENT_CARE_ITEMS,
            events=(
                SaveEvent(
                    persona_key="dhcw_product_lead_clinical",
                    note="Added mental health 111 option 2 routing",
                    roadmap=RoadmapMetadataEdit(last_updated=date(2024, 12, 15)),
                    added_items=(
                        RoadmapItemSpec(
                            key="nhs111-option-2-handoff",
                            placement="next",
                            title=Bilingual(
                                "NHS 111 press 2 crisis team handoff",
                                "Trosglwyddo GIG 111 gwasgwch 2 i dimau argyfwng",
                            ),
                            tags=("Patient safety", "Integration"),
                            organisations=("National", "WAST"),
                        ),
                    ),
                ),
                PublishEvent(
                    persona_key="dhcw_product_lead_clinical",
                    note="Published winter urgent care roadmap",
                ),
            ),
        ),
        # 15. No product family, never published, empty (0 items), 0 leads (roadmap-rights.spec).
        RoadmapSpec(
            slug="national-data-resource",
            short_name="Data Resource",
            title=Bilingual("National Data Resource"),
        ),
        # 16. Retired after publication (seeded-roadmaps.spec verifies hidden from active list).
        RoadmapSpec(
            slug="welsh-patient-administration",
            short_name="Welsh PAS",
            title=Bilingual(
                "Welsh Patient Administration System", "System Gweinyddu Cleifion Cymru"
            ),
            family="Single Record",
            category="National Systems & Data",
            items=_WELSH_PAS_ITEMS,
            events=(
                PublishEvent(
                    persona_key="dhcw_admin_primary",
                    note="Final public snapshot before PAS retirement",
                ),
                RetireEvent(
                    persona_key="dhcw_admin_primary",
                    note="Retired following migration to modernised patient administration",
                ),
            ),
        ),
        # 17. Retired never published, referencing the retired legacy family.
        RoadmapSpec(
            slug="fax-referral-gateway",
            short_name="Fax Gateway",
            title=Bilingual("Fax Referral Gateway"),
            family="Legacy Hospital Records",
            items=(
                RoadmapItemSpec(
                    key="fax-decommission",
                    placement="delivered-this-year",
                    title=Bilingual("Decommission inbound fax lines"),
                    tags=("Legacy migration",),
                    organisations=("National",),
                ),
            ),
            events=(
                RetireEvent(
                    persona_key="dhcw_admin_secondary",
                    note="Retired — fax referrals fully replaced by electronic triage",
                ),
            ),
        ),
    ),
    assigned_by="dhcw_admin_primary",
    # Lowri leads only Choose Pharmacy & NHS Wales App (preserving members.spec & roadmap-rights).
    # Gethin (`dhcw_unassigned_lead`) and `gen_dhcw_lead_3` intentionally hold 0 assignments.
    assignments=(
        RoadmapAssignmentSpec(slug="choose-pharmacy", persona_key="dhcw_product_lead"),
        RoadmapAssignmentSpec(slug="nhs-wales-app", persona_key="dhcw_product_lead"),
        RoadmapAssignmentSpec(slug="nhs-wales-app", persona_key="multi_tenant_member"),
        RoadmapAssignmentSpec(
            slug="laboratory-information-network",
            persona_key="multi_tenant_member",
            ended=True,
        ),
        RoadmapAssignmentSpec(
            slug="laboratory-information-network", persona_key="dhcw_product_lead_clinical"
        ),
        RoadmapAssignmentSpec(
            slug="welsh-clinical-portal", persona_key="dhcw_product_lead_clinical"
        ),
        RoadmapAssignmentSpec(slug="welsh-clinical-portal", persona_key="cross_trust_lead"),
        RoadmapAssignmentSpec(slug="welsh-clinical-portal", persona_key="gen_dhcw_lead_1"),
        RoadmapAssignmentSpec(slug="shared-care-record", persona_key="dhcw_product_lead_clinical"),
        RoadmapAssignmentSpec(
            slug="electronic-prescribing", persona_key="dhcw_product_lead_clinical"
        ),
        RoadmapAssignmentSpec(slug="electronic-prescribing", persona_key="multi_tenant_member"),
        RoadmapAssignmentSpec(slug="urgent-care-triage", persona_key="dhcw_product_lead_clinical"),
        RoadmapAssignmentSpec(slug="patient-messaging", persona_key="dhcw_product_lead_data"),
        RoadmapAssignmentSpec(slug="patient-messaging", persona_key="cross_trust_lead"),
        RoadmapAssignmentSpec(
            slug="digital-appointment-booking", persona_key="dhcw_product_lead_data"
        ),
        RoadmapAssignmentSpec(slug="digital-appointment-booking", persona_key="gen_dhcw_lead_2"),
        RoadmapAssignmentSpec(slug="cancer-informatics", persona_key="dhcw_product_lead_data"),
        RoadmapAssignmentSpec(slug="cancer-informatics", persona_key="gen_dhcw_lead_2"),
        RoadmapAssignmentSpec(slug="gp-clinical-systems", persona_key="cross_trust_lead"),
    ),
    scratches=(
        # Published & up-to-date + Nia's private scratch (invisible to Lowri & Huw).
        RoadmapScratchSpec(
            slug="nhs-wales-app",
            persona_key="multi_tenant_member",
            item_edits=(
                ScratchItemEditSpec(
                    key="proxy-access",
                    phase="Beta",
                    expected_outcome=(
                        "Approved carers manage routine bookings and prescriptions in one place."
                    ),
                ),
            ),
            new_items=(
                ScratchNewItemSpec(
                    key="immunisation-timeline",
                    placement="later",
                    title="Childhood immunisation timeline",
                    description="Show routine NHS Wales vaccinations in one chronological view.",
                    tags=("Accessibility", "Welsh language"),
                    organisations=("National", "PHW"),
                ),
            ),
        ),
        # Draft ahead + Angharad's private scratch with a private `newTags` entry & removal.
        RoadmapScratchSpec(
            slug="patient-messaging",
            persona_key="dhcw_product_lead_data",
            new_tags=("Patient comms",),
            roadmap=ScratchRoadmapEditSpec(status_label="Live", last_updated=date(2025, 1, 14)),
            item_edits=(
                ScratchItemEditSpec(
                    key="clinic-reminders",
                    description=(
                        "Send SMS and app notifications seven days and 24 hours before clinics."
                    ),
                    tags=("Outpatients", "Welsh language", "Patient comms"),
                ),
            ),
            removed_items=("letter-archive",),
        ),
        # Second co-lead (Ieuan) holds an independent scratch on the SAME roadmap (RLS proof).
        RoadmapScratchSpec(
            slug="patient-messaging",
            persona_key="cross_trust_lead",
            item_edits=(
                ScratchItemEditSpec(
                    key="two-way-replies",
                    phase="Beta",
                ),
            ),
            reordered_placements=(("now", ("clinic-reminders", "screening-invites")),),
        ),
        # Never published + private scratch.
        RoadmapScratchSpec(
            slug="digital-appointment-booking",
            persona_key="dhcw_product_lead_data",
            roadmap=ScratchRoadmapEditSpec(product_lead="Angharad Price"),
            new_items=(
                ScratchNewItemSpec(
                    key="clinic-directions-map",
                    placement="later",
                    title="Hospital clinic wayfinding links",
                    tags=("Accessibility", "Mobile first"),
                    organisations=("CAVUHB",),
                ),
            ),
        ),
        # Draft ahead + Bryn's private scratch (combined state).
        RoadmapScratchSpec(
            slug="shared-care-record",
            persona_key="dhcw_product_lead_clinical",
            item_edits=(
                ScratchItemEditSpec(
                    key="social-care-summary",
                    phase="Rolling out",
                ),
            ),
        ),
        # Previously published, now unpublished + Bryn's private scratch.
        RoadmapScratchSpec(
            slug="electronic-prescribing",
            persona_key="dhcw_product_lead_clinical",
            roadmap=ScratchRoadmapEditSpec(status_label="Re-baselining"),
            item_edits=(
                ScratchItemEditSpec(
                    key="paediatric-dosing",
                    placement="now",
                    phase="Alpha",
                ),
            ),
        ),
        # Admin (Rhiannon) holding a private scratch on an unassigned (0 leads) unpublished roadmap.
        RoadmapScratchSpec(
            slug="population-health-analytics",
            persona_key="dhcw_admin_primary",
            roadmap=ScratchRoadmapEditSpec(
                vision="Actionable population health insights for every Welsh health board."
            ),
        ),
        # Admin (Gareth) holding a private scratch on a published & up-to-date roadmap.
        RoadmapScratchSpec(
            slug="urgent-care-triage",
            persona_key="dhcw_admin_secondary",
            item_edits=(
                ScratchItemEditSpec(
                    key="ed-live-queue",
                    phase="Live",
                ),
            ),
        ),
    ),
)
