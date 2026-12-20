import {
  zCategoriesResponse,
  zFamiliesResponse,
  zOrganisationsResponse,
} from "@roadmaps/api-types"

export const PUBLIC_SERVICES = {
  id: "c0ffee00-0000-4000-8000-000000000003",
  name: {
    en: "Digital Services for the Public",
    cy: "Gwasanaethau Digidol Cyhoeddus",
  },
  colour: "#7b2d8e",
}

export const PUBLIC_HEALTH = {
  id: "c0ffee00-0000-4000-8000-000000000011",
  name: { en: "Public Health & Apps", cy: "Iechyd y Cyhoedd ac Apiau" },
}

export const ALL_WALES = "c0ffee00-0000-4000-8000-000000000031"
export const BETSI_CADWALADR = "c0ffee00-0000-4000-8000-000000000032"
export const CARDIFF_AND_VALE = "c0ffee00-0000-4000-8000-000000000033"
export const DIGITAL_HEALTH = "c0ffee00-0000-4000-8000-000000000034"

/**
 * The organisations the items name, as the API lists them: All Wales first, then by
 * English name (STY-131), as the seed's NHS Wales bodies (`apps/api/tools/seed/lists.py`).
 */
export const DHCW_ORGANISATIONS = [
  {
    id: ALL_WALES,
    code: "National",
    shortName: "All Wales",
    name: { en: "All Wales", cy: "Cymru gyfan" },
    national: true,
  },
  {
    id: BETSI_CADWALADR,
    code: "BCUHB",
    shortName: "Betsi Cadwaladr",
    name: {
      en: "Betsi Cadwaladr University Health Board",
      cy: "Bwrdd Iechyd Prifysgol Betsi Cadwaladr",
    },
    national: false,
  },
  {
    id: CARDIFF_AND_VALE,
    code: "CAVUHB",
    shortName: "Cardiff and Vale",
    name: {
      en: "Cardiff and Vale University Health Board",
      cy: "Bwrdd Iechyd Prifysgol Caerdydd a’r Fro",
    },
    national: false,
  },
  {
    id: DIGITAL_HEALTH,
    code: "DHCW",
    shortName: "Digital Health and Care Wales",
    name: {
      en: "Digital Health and Care Wales",
      cy: "Iechyd a Gofal Digidol Cymru",
    },
    national: false,
  },
] as const

/**
 * DHCW's lists the editor reads, by the last segment of their path: its families and
 * categories by English name (STY-128), those the NHS Wales App is in.
 */
const TENANT_LIST_READERS: Readonly<Record<string, () => unknown>> = {
  families: () => zFamiliesResponse.parse({ families: [PUBLIC_SERVICES] }),
  categories: () => zCategoriesResponse.parse({ categories: [PUBLIC_HEALTH] }),
  organisations: () =>
    zOrganisationsResponse.parse({ organisations: [...DHCW_ORGANISATIONS] }),
}

/** Returns the read-only list handler for a tenant list resource segment, if any. */
export function tenantListReader(
  resource: string,
): (() => unknown) | undefined {
  return Object.hasOwn(TENANT_LIST_READERS, resource)
    ? TENANT_LIST_READERS[resource]
    : undefined
}
