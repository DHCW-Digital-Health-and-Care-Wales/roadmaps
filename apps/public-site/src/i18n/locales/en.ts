import type { ReactNode } from "react"
import { plural } from "../plural"
import { sentence } from "../sentence"

/**
 * The public site's English text (ADR-008): its interface, and the fixed text it owns
 * about horizons, sections, built-in categories and organisation groups; roadmap
 * content, with its categories' and organisations' names, stays in the snapshot.
 * This catalogue is the source of truth: `cy.ts` is typed against it. A function fills
 * in values, such as a count or a name, and `sentence()` places an element, such as
 * roadmap content.
 */
export const en = {
  site: {
    title: "DHCW roadmaps",
    skipLink: "Skip to content",
    backToTop: "Back to top",
    organisation: "Digital Health and Care Wales",
    homeLink: "Digital Health and Care Wales roadmaps home",
    phaseBadge: "Beta",
    phaseBanner:
      "This is a new service. We’re still working on ways to improve it.",
    chooseLanguage: "Dewis iaith / Choose language",
    giveFeedback: "Give feedback",
    viewAllRoadmaps: "View all roadmaps",
    months: {
      january: "January",
      february: "February",
      march: "March",
      april: "April",
      may: "May",
      june: "June",
      july: "July",
      august: "August",
      september: "September",
      october: "October",
      november: "November",
      december: "December",
    },
  },
  header: {
    sectionsNav: "Roadmap sections",
    about: "About this roadmap",
    roadmap: "The roadmap",
    openMenu: "Open menu",
    closeMenu: "Close menu",
  },
  footer: {
    copyright: "© Digital Health and Care Wales",
    nav: "Footer links",
    roadmapData: "Roadmap data (JSON)",
    // The link to the Open Government Licence, distinct from the code's licence.
    contentLicence: ({ licence }: { licence: ReactNode }) =>
      sentence(
        "All content is available under the ",
        licence,
        ", except where otherwise stated",
      ),
    contentLicenceName: "Open Government Licence v3.0",
    codeLicence: "Code licence",
    onGitHub: "This project on GitHub",
    listView: "List view",
    cardView: "Card view",
  },
  infoPages: {
    accessibility: {
      heading: "Accessibility statement",
      target:
        "We want as many people as possible to be able to use these roadmaps. We aim to meet the Web Content Accessibility Guidelines (WCAG) 2.2 at level AA.",
    },
    privacy: {
      heading: "Privacy",
      tracking:
        "This site sets no cookies. We use Simple Analytics, a privacy-first service that does not use cookies or collect personal data, to count visits.",
      fonts:
        "Fonts are self-hosted, so your visit is not shared with an external font service.",
    },
  },
  landing: {
    title: "Product roadmaps",
    // Also the landing page's meta description, so keep it short.
    intro:
      "These roadmaps show what we’re working on, what we currently expect to do next and where we think we’re heading. They are not fixed plans and will change as we learn.",
    aboutHeading: "About these roadmaps",
    aboutOpen:
      "We believe being open about our plans is better than waiting until everything is perfect. These roadmaps will evolve as we learn, priorities change and we hear from the people who use and depend on our services.",
    aboutBeta:
      "The roadmaps are also in beta. We are continuing to refine and develop their content so they give our users and our partners what they need to understand our mission and priorities.",
    aboutFeedback:
      "We’d really like to know what you think. Your feedback will help us improve both these roadmaps and how we communicate our plans.",
    browseCategories: "Browse by category",
    search: "Search roadmaps",
    findProduct: "Find a product",
    findProductHint: "Search by name, product family or description",
    roadmapCount: plural("en", {
      one: (count) => `${count} roadmap`,
      other: (count) => `${count} roadmaps`,
    }),
    showingRoadmaps: ({ shown, total }: { shown: number; total: number }) =>
      `Showing ${shown} of ${total} roadmaps`,
    showingRoadmapsFor: ({
      shown,
      total,
      organisation,
    }: {
      shown: number
      total: number
      organisation: ReactNode
    }) => sentence(`Showing ${shown} of ${total} roadmaps for `, organisation),
    showingRoadmapsForWithNational: ({
      shown,
      total,
      organisation,
    }: {
      shown: number
      total: number
      organisation: ReactNode
    }) =>
      sentence(
        `Showing ${shown} of ${total} roadmaps for `,
        organisation,
        ", including all-Wales work",
      ),
    noMatches: "No roadmaps match your search. Try a different word.",
    noMatchesFor: ({ organisation }: { organisation: ReactNode }) =>
      sentence(
        "No roadmaps match your search for ",
        organisation,
        ". Try a different word.",
      ),
    noRoadmaps: "No roadmaps have been published yet.",
    noWorkFor: ({ organisation }: { organisation: ReactNode }) =>
      sentence("No roadmaps have work for ", organisation, " yet."),
    showAllOrganisations: "Show all organisations",
    // A product card's share of items, e.g. "5 of 9" then "items for Powys".
    countOf: ({ shown, total }: { shown: number; total: number }) =>
      `${shown} of ${total}`,
    itemsFor: ({ organisation }: { organisation: ReactNode }) =>
      sentence("items for ", organisation),
    updated: ({ date }: { date: ReactNode }) => sentence("Updated ", date),
    viewRoadmap: "View roadmap",
  },
  filter: {
    // `organisation` is an organisation's short name, or its name where said so.
    byOrganisation: "Filter by organisation",
    filteredByOrganisation: ({ organisation }: { organisation: ReactNode }) =>
      sentence("Filtered by organisation: ", organisation),
    filteredBy: ({ organisation }: { organisation: ReactNode }) =>
      sentence("Filtered by: ", organisation),
    organisation: "Organisation",
    organisationHint: "Show only roadmaps and work for this organisation",
    allOrganisations: "All organisations",
    // An organisation in the dropdown; one with no abbreviation shows its name alone.
    nameWithAbbreviation: ({
      name,
      abbreviation,
    }: {
      name: string
      abbreviation: string
    }) => `${name} (${abbreviation})`,
    includeAllWales: "Include all-Wales work",
    includeAllWalesHint:
      "Work for every organisation in Wales, such as national systems",
    clearFilter: "Clear filter",
    clear: "Clear",
    organisations: "Organisations:",
    // Hidden text before an organisation pill's name.
    byPill: "Filter by",
    showAllItemsAgain: "Show all items again",
    showOnlyWorkFor: ({ organisation }: { organisation: string }) =>
      `Show only work for ${organisation}`,
  },
  roadmap: {
    allRoadmaps: "All roadmaps",
    status: ({ status }: { status: ReactNode }) => sentence("Status: ", status),
    lastUpdated: ({ date }: { date: ReactNode }) =>
      sentence("Last updated: ", date),
    productLead: ({ name }: { name: string }) => `Product lead: ${name}`,
    vision: "Our vision",
    value: "Our value",
    intro:
      "This roadmap shows what we're working on now, what's coming next and the direction we expect to take later.",
    horizonsHeading: "Now, Next and Later",
    horizonNote:
      "We don't put dates on this work, and the order isn't a priority list.",
    heading: "The roadmap",
    description:
      "Each card shows a change we're working on now, planning to take on next, or working towards later.",
    details: "What this covers",
    // The details' summary, naming the item for screen readers alone.
    detailsFor: ({
      title,
      hidden,
    }: {
      title: ReactNode
      hidden: (text: ReactNode) => ReactNode
    }) => sentence("What this covers", hidden(sentence(": ", title))),
    outcome: "Outcome",
    tags: "Tags:",
    atAGlance: "At a glance",
    openAll: "Open all",
    closeAll: "Close all",
    nothingYet: "Nothing to show here yet.",
    nothingFor: ({ organisation }: { organisation: ReactNode }) =>
      sentence("Nothing for ", organisation, " here."),
    showHiddenItems: plural("en", {
      one: (count) => `Show ${count} hidden item`,
      other: (count) => `Show ${count} hidden items`,
    }),
    showingItemsFor: ({
      shown,
      total,
      organisation,
    }: {
      shown: number
      total: number
      organisation: ReactNode
    }) => sentence(`Showing ${shown} of ${total} items for `, organisation),
    showingItemsForWithNational: ({
      shown,
      total,
      organisation,
    }: {
      shown: number
      total: number
      organisation: ReactNode
    }) =>
      sentence(
        `Showing ${shown} of ${total} items for `,
        organisation,
        ", including all-Wales work",
      ),
    showingAllItems: ({ total }: { total: number }) =>
      `Showing all ${total} items`,
    includesAllWales: "Includes work for all of Wales.",
    filterHelp:
      "The count next to each heading shows how many items match. Select an organisation on any card to switch to it.",
    showAllItems: "Show all items",
    countInParentheses: ({ value }: { value: string }) => `(${value})`,
    // After a filtered count in the list view's "At a glance", e.g. "2 of 5".
    ofTotal: ({ total }: { total: number }) => `of ${total}`,
  },
  notFound: {
    heading: "Roadmap not found",
    body: ({ slug }: { slug: string }) =>
      `We couldn’t find a roadmap called “${slug}”. It may have moved or been removed.`,
    generic: "We couldn’t find that page. It may have moved or been removed.",
  },
  horizons: {
    now: {
      label: "Now",
      definition:
        "Work that is underway now and shaping the next changes to the service.",
    },
    next: {
      label: "Next",
      definition:
        "Work we expect to pick up soon as current delivery moves forward.",
    },
    later: {
      label: "Later",
      definition:
        "Longer-term direction that will keep evolving as we learn more.",
    },
  },
  sections: {
    "recently-delivered": {
      heading: "Recently delivered",
      description:
        "Work we've completed recently and that is now live in the service.",
    },
    "delivered-this-year": {
      heading: "Other work we have delivered this year",
      description:
        "A broader view of the delivery this year that sits outside the main roadmap horizons.",
    },
    "not-doing": {
      heading: "Not doing right now",
      description:
        "Being clear about what we’re not doing keeps the focus where it matters.",
    },
  },
  // The built-in categories' descriptions, by key; a category's name is the roadmaps'.
  categories: {
    "public-health-apps":
      "Vaccination, screening and digital services for the public",
    "gp-community-services":
      "GP practices, community pharmacies and care closer to home",
    "tests-scans-results":
      "Requesting tests, laboratory systems and reporting results",
    "urgent-emergency-care": "Emergency departments and unscheduled care",
    "hospital-specialist-care":
      "Hospital records, nursing, pharmacy and specialist services",
    "national-systems-data":
      "Shared records, national data and connecting systems",
  },
  otherCategory: {
    label: "Other roadmaps",
    description: "Roadmaps not yet in a category",
  },
  organisationGroups: {
    "all-wales": "All of Wales",
    "health-boards": "Health boards",
    "nhs-trusts": "NHS trusts",
    "special-health-authorities": "Special health authorities",
    "other-nhs-wales-bodies": "Other NHS Wales bodies",
  },
}
