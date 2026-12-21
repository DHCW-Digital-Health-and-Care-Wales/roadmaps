"""Canonical seeded tenants, `local_mock` personas, generated member slots and invitations.

`STY-106`'s local mock OIDC provider imports `LOCAL_MOCK_ISSUER`, `TENANT_SPECS`,
`NAMED_PERSONAS` and `UNINVITED_PERSONA` directly so subjects, emails and display names
never drift (`STY-093` D11, `STY-106` D3).
"""

from collections.abc import Mapping
from dataclasses import dataclass
from types import MappingProxyType
from typing import Final

from roadmaps_api.authz import ShippedRoleKey
from roadmaps_api.identity import LOCAL_MOCK_ISSUER
from roadmaps_api.services.invitations import InvitationStatus

DHCW_SLUG: Final = "dhcw"
CWM_AUR_SLUG: Final = "cwm-aur"
GLAN_MOR_SLUG: Final = "glan-mor"

__all__ = [
    "CWM_AUR_SLUG",
    "DHCW_SLUG",
    "GENERATED_MEMBER_SLOTS",
    "GLAN_MOR_SLUG",
    "LOCAL_MOCK_ISSUER",
    "NAMED_PERSONAS",
    "TENANT_INVITATIONS",
    "TENANT_PRIMARY_ADMIN",
    "TENANT_SPECS",
    "UNINVITED_PERSONA",
    "GeneratedMemberSlot",
    "InvitationStatus",
    "InvitationTemplate",
    "PersonaSpec",
    "TenantSpec",
    "active_tenant_roles",
]


@dataclass(frozen=True)
class TenantSpec:
    slug: str
    name_en: str
    name_cy: str


TENANT_SPECS: Final[tuple[TenantSpec, ...]] = (
    TenantSpec(
        slug=DHCW_SLUG,
        name_en="Digital Health and Care Wales",
        name_cy="Iechyd a Gofal Digidol Cymru",
    ),
    TenantSpec(
        slug=CWM_AUR_SLUG,
        name_en="Cwm Aur Health Board",
        name_cy="Bwrdd Iechyd Cwm Aur",
    ),
    TenantSpec(
        slug=GLAN_MOR_SLUG,
        name_en="Glan Môr Specialist Care Trust",
        name_cy="Ymddiriedolaeth Gofal Arbenigol Glan Môr",
    ),
)

TENANT_PRIMARY_ADMIN: Final[dict[str, str]] = {
    DHCW_SLUG: "dhcw_admin_primary",
    CWM_AUR_SLUG: "cwm_aur_admin",
    GLAN_MOR_SLUG: "glan_mor_admin",
}


@dataclass(frozen=True)
class PersonaSpec:
    key: str
    display_name: str
    email: str
    issuer: str
    subject: str
    memberships: tuple[tuple[str, ShippedRoleKey], ...]
    ended_in_tenants: frozenset[str] = frozenset()
    disabled: bool = False


NAMED_PERSONAS: Final[tuple[PersonaSpec, ...]] = (
    # Append new personas at the end only so no earlier persona's deterministic IDs shift
    # (`STY-127` D4 — IDs derive from list position). First ten keep their original order.
    PersonaSpec(
        key="dhcw_admin_primary",
        display_name="Rhiannon Davies",
        email="rhiannon.davies@dhcw.example",
        issuer=LOCAL_MOCK_ISSUER,
        subject="local-dhcw-admin-1",
        memberships=((DHCW_SLUG, ShippedRoleKey.ADMIN),),
    ),
    PersonaSpec(
        key="dhcw_admin_secondary",
        display_name="Gareth Evans",
        email="gareth.evans@dhcw.example",
        issuer=LOCAL_MOCK_ISSUER,
        subject="local-dhcw-admin-2",
        memberships=((DHCW_SLUG, ShippedRoleKey.ADMIN),),
    ),
    PersonaSpec(
        key="dhcw_product_lead",
        display_name="Lowri Williams",
        email="lowri.williams@dhcw.example",
        issuer=LOCAL_MOCK_ISSUER,
        subject="local-dhcw-product-lead",
        memberships=((DHCW_SLUG, ShippedRoleKey.PRODUCT_LEAD),),
    ),
    PersonaSpec(
        key="dhcw_viewer",
        display_name="Huw Thomas",
        email="huw.thomas@dhcw.example",
        issuer=LOCAL_MOCK_ISSUER,
        subject="local-dhcw-viewer",
        memberships=((DHCW_SLUG, ShippedRoleKey.VIEWER),),
    ),
    PersonaSpec(
        key="multi_tenant_member",
        display_name="Nia Jones",
        email="nia.jones@dhcw.example",
        issuer=LOCAL_MOCK_ISSUER,
        subject="local-multi-tenant",
        memberships=(
            (DHCW_SLUG, ShippedRoleKey.PRODUCT_LEAD),
            (CWM_AUR_SLUG, ShippedRoleKey.ADMIN),
        ),
    ),
    PersonaSpec(
        key="cwm_aur_admin",
        display_name="Iwan Roberts",
        email="iwan.roberts@cwm-aur.example",
        issuer=LOCAL_MOCK_ISSUER,
        subject="local-cwm-aur-admin",
        memberships=((CWM_AUR_SLUG, ShippedRoleKey.ADMIN),),
    ),
    PersonaSpec(
        key="dhcw_ended_member",
        display_name="Elen Pritchard",
        email="elen.pritchard@dhcw.example",
        issuer=LOCAL_MOCK_ISSUER,
        subject="local-dhcw-ended",
        memberships=((DHCW_SLUG, ShippedRoleKey.VIEWER),),
        ended_in_tenants=frozenset({DHCW_SLUG}),
    ),
    PersonaSpec(
        key="dhcw_disabled_person",
        display_name="Owen Hughes",
        email="owen.hughes@dhcw.example",
        issuer=LOCAL_MOCK_ISSUER,
        subject="local-dhcw-disabled",
        memberships=((DHCW_SLUG, ShippedRoleKey.VIEWER),),
        disabled=True,
    ),
    PersonaSpec(
        key="cwm_aur_product_lead",
        display_name="Carys Lewis",
        email="carys.lewis@cwm-aur.example",
        issuer=LOCAL_MOCK_ISSUER,
        subject="local-cwm-aur-product-lead",
        memberships=((CWM_AUR_SLUG, ShippedRoleKey.PRODUCT_LEAD),),
    ),
    # A co-lead for Carys Lewis's roadmaps, assigned to none (`STY-168` D12).
    PersonaSpec(
        key="cwm_aur_co_lead",
        display_name="Dafydd Owen",
        email="dafydd.owen@cwm-aur.example",
        issuer=LOCAL_MOCK_ISSUER,
        subject="local-cwm-aur-co-lead",
        memberships=((CWM_AUR_SLUG, ShippedRoleKey.PRODUCT_LEAD),),
    ),
    # Expanded cast (`CHO-142`): additional roles, unassigned leads and multi-tenant users.
    PersonaSpec(
        key="dhcw_product_lead_clinical",
        display_name="Bryn Edwards",
        email="bryn.edwards@dhcw.example",
        issuer=LOCAL_MOCK_ISSUER,
        subject="local-dhcw-product-lead-clinical",
        memberships=((DHCW_SLUG, ShippedRoleKey.PRODUCT_LEAD),),
    ),
    PersonaSpec(
        key="dhcw_product_lead_data",
        display_name="Angharad Price",
        email="angharad.price@dhcw.example",
        issuer=LOCAL_MOCK_ISSUER,
        subject="local-dhcw-product-lead-data",
        memberships=((DHCW_SLUG, ShippedRoleKey.PRODUCT_LEAD),),
    ),
    # A DHCW Product Lead assigned to no roadmap (and who joined via a redeemed invitation).
    PersonaSpec(
        key="dhcw_unassigned_lead",
        display_name="Gethin Morgan",
        email="gethin.morgan@dhcw.example",
        issuer=LOCAL_MOCK_ISSUER,
        subject="local-dhcw-unassigned-lead",
        memberships=((DHCW_SLUG, ShippedRoleKey.PRODUCT_LEAD),),
    ),
    PersonaSpec(
        key="cwm_aur_product_lead_acute",
        display_name="Megan Griffiths",
        email="megan.griffiths@cwm-aur.example",
        issuer=LOCAL_MOCK_ISSUER,
        subject="local-cwm-aur-product-lead-acute",
        memberships=((CWM_AUR_SLUG, ShippedRoleKey.PRODUCT_LEAD),),
    ),
    PersonaSpec(
        key="cwm_aur_viewer",
        display_name="Aled Jenkins",
        email="aled.jenkins@cwm-aur.example",
        issuer=LOCAL_MOCK_ISSUER,
        subject="local-cwm-aur-viewer",
        memberships=((CWM_AUR_SLUG, ShippedRoleKey.VIEWER),),
    ),
    PersonaSpec(
        key="glan_mor_admin",
        display_name="Siân Lloyd",
        email="sian.lloyd@glan-mor.example",
        issuer=LOCAL_MOCK_ISSUER,
        subject="local-glan-mor-admin",
        memberships=((GLAN_MOR_SLUG, ShippedRoleKey.ADMIN),),
    ),
    PersonaSpec(
        key="glan_mor_product_lead",
        display_name="Harri Rees",
        email="harri.rees@glan-mor.example",
        issuer=LOCAL_MOCK_ISSUER,
        subject="local-glan-mor-product-lead",
        memberships=((GLAN_MOR_SLUG, ShippedRoleKey.PRODUCT_LEAD),),
    ),
    # Unassigned in Glan Môr (holds an ended assignment from a handover).
    PersonaSpec(
        key="glan_mor_unassigned_lead",
        display_name="Llio Parry",
        email="llio.parry@glan-mor.example",
        issuer=LOCAL_MOCK_ISSUER,
        subject="local-glan-mor-unassigned-lead",
        memberships=((GLAN_MOR_SLUG, ShippedRoleKey.PRODUCT_LEAD),),
    ),
    PersonaSpec(
        key="glan_mor_viewer",
        display_name="Osian Williams",
        email="osian.williams@glan-mor.example",
        issuer=LOCAL_MOCK_ISSUER,
        subject="local-glan-mor-viewer",
        memberships=((GLAN_MOR_SLUG, ShippedRoleKey.VIEWER),),
    ),
    PersonaSpec(
        key="glan_mor_ended_member",
        display_name="Emyr Thomas",
        email="emyr.thomas@glan-mor.example",
        issuer=LOCAL_MOCK_ISSUER,
        subject="local-glan-mor-ended",
        memberships=((GLAN_MOR_SLUG, ShippedRoleKey.PRODUCT_LEAD),),
        ended_in_tenants=frozenset({GLAN_MOR_SLUG}),
    ),
    # Spans all three tenants in all three shipped roles.
    PersonaSpec(
        key="all_tenants_architect",
        display_name="Catrin Hughes",
        email="catrin.hughes@dhcw.example",
        issuer=LOCAL_MOCK_ISSUER,
        subject="local-all-tenants-architect",
        memberships=(
            (DHCW_SLUG, ShippedRoleKey.ADMIN),
            (CWM_AUR_SLUG, ShippedRoleKey.PRODUCT_LEAD),
            (GLAN_MOR_SLUG, ShippedRoleKey.VIEWER),
        ),
    ),
    # Active Product Lead across DHCW and Glan Môr, with an ended Viewer membership in Cwm Aur.
    PersonaSpec(
        key="cross_trust_lead",
        display_name="Ieuan Davies",
        email="ieuan.davies@glan-mor.example",
        issuer=LOCAL_MOCK_ISSUER,
        subject="local-cross-trust-lead",
        memberships=(
            (GLAN_MOR_SLUG, ShippedRoleKey.PRODUCT_LEAD),
            (DHCW_SLUG, ShippedRoleKey.PRODUCT_LEAD),
            (CWM_AUR_SLUG, ShippedRoleKey.VIEWER),
        ),
        ended_in_tenants=frozenset({CWM_AUR_SLUG}),
    ),
    # Second Glan Môr Admin (avoiding last-admin blocks) who also views Cwm Aur.
    PersonaSpec(
        key="glan_mor_admin_multi",
        display_name="Cerys Owen",
        email="cerys.owen@glan-mor.example",
        issuer=LOCAL_MOCK_ISSUER,
        subject="local-glan-mor-admin-multi",
        memberships=(
            (GLAN_MOR_SLUG, ShippedRoleKey.ADMIN),
            (CWM_AUR_SLUG, ShippedRoleKey.VIEWER),
        ),
    ),
)

# Exported for STY-106's local mock OIDC provider; never seeded into PostgreSQL.
UNINVITED_PERSONA: Final[PersonaSpec] = PersonaSpec(
    key="uninvited_person",
    display_name="Sioned Parry",
    email="sioned.parry@dhcw.example",
    issuer=LOCAL_MOCK_ISSUER,
    subject="local-uninvited",
    memberships=(),
)


@dataclass(frozen=True)
class GeneratedMemberSlot:
    """One Faker-generated member, addressable by `key` for optional roadmap assignments."""

    key: str
    email_domain: str
    memberships: tuple[tuple[str, ShippedRoleKey], ...]


GENERATED_MEMBER_SLOTS: Final[tuple[GeneratedMemberSlot, ...]] = (
    # DHCW single-tenant generated members (first 2 leads assigned, 3rd unassigned, 3 viewers).
    GeneratedMemberSlot(
        "gen_dhcw_lead_1", "dhcw.example", ((DHCW_SLUG, ShippedRoleKey.PRODUCT_LEAD),)
    ),
    GeneratedMemberSlot(
        "gen_dhcw_lead_2", "dhcw.example", ((DHCW_SLUG, ShippedRoleKey.PRODUCT_LEAD),)
    ),
    GeneratedMemberSlot(
        "gen_dhcw_lead_3", "dhcw.example", ((DHCW_SLUG, ShippedRoleKey.PRODUCT_LEAD),)
    ),
    GeneratedMemberSlot("gen_dhcw_viewer_1", "dhcw.example", ((DHCW_SLUG, ShippedRoleKey.VIEWER),)),
    GeneratedMemberSlot("gen_dhcw_viewer_2", "dhcw.example", ((DHCW_SLUG, ShippedRoleKey.VIEWER),)),
    GeneratedMemberSlot("gen_dhcw_viewer_3", "dhcw.example", ((DHCW_SLUG, ShippedRoleKey.VIEWER),)),
    # Cwm Aur single-tenant generated members.
    GeneratedMemberSlot(
        "gen_cwm_aur_lead_1", "cwm-aur.example", ((CWM_AUR_SLUG, ShippedRoleKey.PRODUCT_LEAD),)
    ),
    GeneratedMemberSlot(
        "gen_cwm_aur_lead_2", "cwm-aur.example", ((CWM_AUR_SLUG, ShippedRoleKey.PRODUCT_LEAD),)
    ),
    GeneratedMemberSlot(
        "gen_cwm_aur_viewer_1", "cwm-aur.example", ((CWM_AUR_SLUG, ShippedRoleKey.VIEWER),)
    ),
    GeneratedMemberSlot(
        "gen_cwm_aur_viewer_2", "cwm-aur.example", ((CWM_AUR_SLUG, ShippedRoleKey.VIEWER),)
    ),
    # Glan Môr single-tenant generated members.
    GeneratedMemberSlot(
        "gen_glan_mor_lead_1", "glan-mor.example", ((GLAN_MOR_SLUG, ShippedRoleKey.PRODUCT_LEAD),)
    ),
    GeneratedMemberSlot(
        "gen_glan_mor_lead_2", "glan-mor.example", ((GLAN_MOR_SLUG, ShippedRoleKey.PRODUCT_LEAD),)
    ),
    GeneratedMemberSlot(
        "gen_glan_mor_viewer_1", "glan-mor.example", ((GLAN_MOR_SLUG, ShippedRoleKey.VIEWER),)
    ),
    GeneratedMemberSlot(
        "gen_glan_mor_viewer_2", "glan-mor.example", ((GLAN_MOR_SLUG, ShippedRoleKey.VIEWER),)
    ),
    # Multi-tenant generated members.
    GeneratedMemberSlot(
        "gen_multi_dhcw_glan_mor",
        "dhcw.example",
        (
            (DHCW_SLUG, ShippedRoleKey.VIEWER),
            (GLAN_MOR_SLUG, ShippedRoleKey.PRODUCT_LEAD),
        ),
    ),
    GeneratedMemberSlot(
        "gen_multi_cwm_aur_glan_mor",
        "cwm-aur.example",
        (
            (CWM_AUR_SLUG, ShippedRoleKey.VIEWER),
            (GLAN_MOR_SLUG, ShippedRoleKey.VIEWER),
        ),
    ),
)


@dataclass(frozen=True, kw_only=True)
class InvitationTemplate:
    """Declarative seeded invitation for one tenant, person- or platform-job-issued."""

    label: str
    email: str
    role_key: ShippedRoleKey
    status: InvitationStatus
    invited_by: str | None = None
    platform_execution_id: str | None = None
    redeemed_by: str | None = None


def active_tenant_roles() -> Mapping[tuple[str, str], ShippedRoleKey]:
    """Immutable `(tenant_slug, persona_key) -> role` map for every active seeded member."""
    roles: dict[tuple[str, str], ShippedRoleKey] = {}
    for persona in NAMED_PERSONAS:
        if persona.disabled:
            continue
        for tenant_slug, role_key in persona.memberships:
            if tenant_slug not in persona.ended_in_tenants:
                roles[(tenant_slug, persona.key)] = role_key
    for slot in GENERATED_MEMBER_SLOTS:
        for tenant_slug, role_key in slot.memberships:
            roles[(tenant_slug, slot.key)] = role_key
    return MappingProxyType(roles)


TENANT_INVITATIONS: Final[dict[str, tuple[InvitationTemplate, ...]]] = {
    DHCW_SLUG: (
        InvitationTemplate(
            label="dhcw:pending",
            email="invite.pending@dhcw.example",
            role_key=ShippedRoleKey.PRODUCT_LEAD,
            status="pending",
            invited_by="dhcw_admin_primary",
        ),
        InvitationTemplate(
            label="dhcw:admin-platform",
            email="invite.admin.pending@dhcw.example",
            role_key=ShippedRoleKey.ADMIN,
            status="pending",
            platform_execution_id="seed-platform-bootstrap-dhcw-01",
        ),
        InvitationTemplate(
            label="dhcw:viewer-pending",
            email="invite.viewer.pending@dhcw.example",
            role_key=ShippedRoleKey.VIEWER,
            status="pending",
            invited_by="dhcw_admin_secondary",
        ),
        InvitationTemplate(
            label="dhcw:revoked",
            email="invite.revoked@dhcw.example",
            role_key=ShippedRoleKey.VIEWER,
            status="revoked",
            invited_by="dhcw_admin_primary",
        ),
        InvitationTemplate(
            label="dhcw:expired",
            email="invite.expired@dhcw.example",
            role_key=ShippedRoleKey.PRODUCT_LEAD,
            status="expired",
            invited_by="dhcw_admin_primary",
        ),
        InvitationTemplate(
            label="dhcw:redeemed",
            email="gethin.morgan@dhcw.example",
            role_key=ShippedRoleKey.PRODUCT_LEAD,
            status="redeemed",
            invited_by="dhcw_admin_primary",
            redeemed_by="dhcw_unassigned_lead",
        ),
    ),
    CWM_AUR_SLUG: (
        InvitationTemplate(
            label="cwm-aur:pending",
            email="invite.pending@cwm-aur.example",
            role_key=ShippedRoleKey.PRODUCT_LEAD,
            status="pending",
            invited_by="cwm_aur_admin",
        ),
        InvitationTemplate(
            label="cwm-aur:revoked",
            email="invite.revoked@cwm-aur.example",
            role_key=ShippedRoleKey.ADMIN,
            status="revoked",
            invited_by="cwm_aur_admin",
        ),
        InvitationTemplate(
            label="cwm-aur:expired",
            email="invite.expired@cwm-aur.example",
            role_key=ShippedRoleKey.VIEWER,
            status="expired",
            invited_by="multi_tenant_member",
        ),
    ),
    GLAN_MOR_SLUG: (
        InvitationTemplate(
            label="glan-mor:pending",
            email="invite.pending@glan-mor.example",
            role_key=ShippedRoleKey.PRODUCT_LEAD,
            status="pending",
            invited_by="glan_mor_admin",
        ),
        InvitationTemplate(
            label="glan-mor:viewer-pending",
            email="invite.viewer.pending@glan-mor.example",
            role_key=ShippedRoleKey.VIEWER,
            status="pending",
            invited_by="glan_mor_admin_multi",
        ),
        InvitationTemplate(
            label="glan-mor:expired",
            email="invite.expired@glan-mor.example",
            role_key=ShippedRoleKey.PRODUCT_LEAD,
            status="expired",
            invited_by="glan_mor_admin",
        ),
    ),
}
