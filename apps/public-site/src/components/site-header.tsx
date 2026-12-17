import { useState } from "react"
import { Menu, X } from "lucide-react"
import logoImage from "../assets/dhcw-logo.png"
import { useLanguage, useStrings } from "../i18n"
import type { OrgFilter } from "../lib/types"
import { onNavigate, pathFor, withOrgFilter } from "../lib/router"
import { FilterChip, FilterStrip } from "./header-filter"
import { LanguageToggle } from "./language-toggle"
import headerClasses from "./site-header.module.css"
import a11yClasses from "./visually-hidden.module.css"

/**
 * Brand header: navy bar with the DHCW logo (linking to all
 * roadmaps), in-page navigation on product pages, the organisation filter
 * while one is set, and the language toggle. Below `--desktop` the section links
 * move into a menu button, so the filter chip and language toggle fit on one
 * line; on `--narrow` screens the filter gets its own line. It's fixed to the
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
      className={headerClasses.header}
      onBlur={(event) => {
        if (
          event.relatedTarget &&
          !event.currentTarget.contains(event.relatedTarget)
        ) {
          setMobileMenuOpen(false)
        }
      }}
    >
      <div className={headerClasses.bar}>
        <a
          href={home}
          onClick={onNavigate(home)}
          className={headerClasses.home}
          aria-label={strings.site.homeLink}
        >
          <img src={logoImage} alt={strings.site.organisation} />
        </a>

        <div className={headerClasses.controls}>
          {navLinks.length > 0 ? (
            <nav
              aria-label={strings.header.sectionsNav}
              className={headerClasses.sections}
            >
              <ul>
                {navLinks.map((link) => (
                  <li key={link.href}>
                    <a href={link.href}>{link.label}</a>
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
              className={headerClasses.menuButton}
            >
              <span className={a11yClasses.visuallyHidden}>
                {mobileMenuOpen
                  ? strings.header.closeMenu
                  : strings.header.openMenu}
              </span>
              {mobileMenuOpen ? (
                <X aria-hidden="true" />
              ) : (
                <Menu aria-hidden="true" />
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
          className={headerClasses.menu}
        >
          <ul>
            {navLinks.map((link) => (
              <li key={link.href}>
                <a
                  href={link.href}
                  onClick={() => {
                    setMobileMenuOpen(false)
                  }}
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
