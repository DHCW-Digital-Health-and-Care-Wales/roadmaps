import { useState } from "react"
import { Menu, X } from "lucide-react"
import logoImage from "../assets/dhcw-logo.png"
import { useLanguage, useStrings } from "../i18n"
import type { OrgFilter } from "../lib/types"
import { onNavigate, pathFor, withOrgFilter } from "../lib/router"
import { FilterChip, FilterStrip } from "./header-filter"
import { LanguageToggle } from "./language-toggle"

/**
 * Brand header: navy bar with the DHCW logo (linking to all
 * roadmaps), in-page navigation on product pages, the organisation filter
 * while one is set, and the language toggle. Below `lg` the section links
 * move into a menu button, so the filter chip and language toggle fit on one
 * line; below `sm` the filter goes on a line of its own. It's fixed to the
 * top, except on short screens (such as 400% zoom), where it scrolls away
 * with the page instead of covering it. It stays out of the flow either way,
 * so the space below it still lines up.
 */
export function SiteHeader({
  filter,
  showSectionLinks = false,
}: {
  filter: OrgFilter
  showSectionLinks?: boolean
}) {
  const { lang } = useLanguage()
  const strings = useStrings()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const navLinks = showSectionLinks
    ? [
        { href: "#about", label: strings.header.about },
        { href: "#roadmap", label: strings.header.roadmap },
      ]
    : []
  const home = withOrgFilter(pathFor(lang, null), filter)

  return (
    <header
      className="fixed inset-x-0 top-0 z-50 bg-header text-compact text-inverse shadow-md short:absolute"
      onBlur={(event) => {
        if (
          event.relatedTarget &&
          !event.currentTarget.contains(event.relatedTarget)
        ) {
          setMobileMenuOpen(false)
        }
      }}
    >
      <div className="mx-auto flex h-18 max-w-content items-center justify-between gap-2 px-page py-3 sm:h-22 sm:gap-4">
        <a
          href={home}
          onClick={onNavigate(home)}
          className="flex min-w-0 items-center"
          aria-label={strings.site.homeLink}
        >
          <img
            src={logoImage}
            alt={strings.site.organisation}
            className="max-h-12 w-35 object-contain sm:max-h-16 sm:w-46"
          />
        </a>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
          {navLinks.length > 0 ? (
            <nav
              aria-label={strings.header.sectionsNav}
              className="hidden lg:block"
            >
              <ul className="flex items-center gap-2">
                {navLinks.map((link) => (
                  <li key={link.href}>
                    <a
                      href={link.href}
                      className="rounded-sm px-3 py-2 text-meta font-medium transition-colors hover:bg-surface hover:text-header"
                    >
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}

          {filter.org ? <FilterChip org={filter.org} /> : null}
          <LanguageToggle />

          {navLinks.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen((open) => !open)
              }}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-nav"
              className="rounded-sm p-2 transition-colors hover:bg-primary-hover lg:hidden"
            >
              <span className="sr-only">
                {mobileMenuOpen
                  ? strings.header.closeMenu
                  : strings.header.openMenu}
              </span>
              {mobileMenuOpen ? (
                <X className="h-6 w-6" aria-hidden="true" />
              ) : (
                <Menu className="h-6 w-6" aria-hidden="true" />
              )}
            </button>
          ) : null}
        </div>
      </div>

      {filter.org ? <FilterStrip org={filter.org} /> : null}

      {mobileMenuOpen && navLinks.length > 0 && (
        <nav
          id="mobile-nav"
          aria-label={strings.header.sectionsNav}
          className="border-t border-inverse px-4 pb-4 lg:hidden"
        >
          <ul className="flex flex-col gap-1 pt-2">
            {navLinks.map((link) => (
              <li key={link.href}>
                <a
                  href={link.href}
                  onClick={() => {
                    setMobileMenuOpen(false)
                  }}
                  className="block rounded-sm px-3 py-2 font-medium transition-colors hover:bg-surface hover:text-header"
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </header>
  )
}
