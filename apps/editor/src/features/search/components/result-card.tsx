import { Link } from "@tanstack/react-router"
import { CircleUserRoundIcon } from "lucide-react"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { textLinkClasses } from "@/components/layout/text-link-classes"
import { Skeleton } from "@/components/ui/skeleton"
import { type LocalisedText, resolve } from "@/domain/roadmap/localised-text"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { roadmapChangeCues } from "@/domain/roadmap/roadmap-change-cues"
import { roleName } from "@/features/auth/role-name"
import type { AssignedRoadmaps } from "@/features/members/assigned-roadmaps"
import { UNPUBLISHED_DRAFT_CUE } from "@/features/roadmaps/components/change-cue-definitions"
import { ContentText } from "@/features/roadmaps/components/content-text"
import { NotPublishedBadge } from "@/features/roadmaps/components/not-published-badge"
import { RoadmapSwatch } from "@/features/roadmaps/components/roadmap-swatch"
import { useContent, useWritten } from "@/features/roadmaps/hooks/use-content"
import type { CardLeads } from "@/features/roadmaps/hooks/use-roadmaps-with-leads"
import { leadNames } from "@/features/roadmaps/lead-names"
import { FoundText } from "@/features/roadmaps/navigation/found-text"
import { tenantLinks } from "@/features/roadmaps/navigation/workspace-links"
import { searchableText } from "@/features/roadmaps/searchable-text"
import { useLanguage } from "@/i18n"

import { excerptOf } from "../excerpt"
import type { ItemResult, PersonResult, RoadmapResult } from "../find-results"
import { joined, partsIn, type SearchQuery } from "../search-query"

/** The most leads a result names, as a roadmap's card does; the rest are counted. */
const NAMED_LEADS = { max: 2 }

/** What a result's link takes: where it leads. */
type ResultLink =
  | ReturnType<ReturnType<typeof tenantLinks>["roadmap"]>
  | ReturnType<ReturnType<typeof tenantLinks>["item"]>
  | ReturnType<typeof tenantLinks>["members"]

/** Each field but a title or a name, as the editor names it elsewhere. */
const FIELD_KEYS = {
  shortName: "roadmaps.add.shortName",
  family: "roadmaps.productDetails.fields.family",
  vision: "roadmaps.productDetails.fields.vision",
  serviceDescription: "roadmaps.productDetails.fields.serviceDescription",
  productLead: "roadmaps.edit.roadmapFields.productLead",
  description: "roadmaps.items.fields.description",
  expectedOutcome: "roadmaps.items.fields.expectedOutcome",
  details: "roadmaps.items.fields.details",
  phase: "roadmaps.items.fields.phase",
  tags: "roadmaps.items.fields.tags",
} as const

type Matches = RoadmapResult["matches"]

/** A result: its mark, its title as a heading and a link, and what is under it. */
function ResultCard({
  mark,
  link,
  title,
  children,
}: {
  mark: ReactNode
  link: ResultLink
  title: ReactNode
  children: ReactNode
}) {
  return (
    <li className="flex gap-3.5 border bg-card p-4 text-card-foreground">
      {mark}
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 text-body-xs wrap-anywhere">
        <h3 className="text-heading-xs">
          <Link {...link} className={textLinkClasses}>
            {title}
          </Link>
        </h3>
        {children}
      </div>
    </li>
  )
}

/**
 * A text in the interface's language, with what the search found in it marked; of a title,
 * what a title filtered by did too, by its `matches`.
 */
function FoundContent({
  value,
  query,
  matches = [],
}: {
  value: LocalisedText
  query: SearchQuery
  matches?: Matches
}) {
  const { text, language } = resolve(value, useLanguage())
  const { lang } = useWritten()(text, language)
  const filteredBy = matches.filter(
    (match) => match.field === "title" && match.language === language,
  )
  return (
    <span lang={lang}>
      <FoundText
        text={text}
        parts={joined([
          ...partsIn({ ...searchableText(text), language }, query.terms),
          ...filteredBy.flatMap(({ parts }) => parts),
        ])}
        mark="highlight"
      />
    </span>
  )
}

/**
 * Why a result was found, where its title on screen doesn't say: each text that matched,
 * by its field's name, with the words around the match, in its own language (S3, S4).
 */
function MatchLines({
  matches,
  title,
  of,
}: {
  matches: Matches
  title: LocalisedText
  of: "item" | "product"
}) {
  const { t } = useTranslation()
  const writtenIn = useWritten()
  const shownTitle = resolve(title, useLanguage())
  return matches
    .filter(
      ({ field, language }) =>
        field !== "title" || language !== shownTitle.language,
    )
    .map(({ field, language, text, parts }) => {
      const excerpt = excerptOf(text, parts)
      const name =
        field === "title" || field === "name"
          ? t(`roadmaps.comparison.fields.title.${of}`)
          : t(FIELD_KEYS[field])
      return (
        <p key={`${field} ${language ?? ""} ${text}`}>
          <strong>{t("search.field", { name })}</strong>{" "}
          <span lang={writtenIn(text, language).lang}>
            <FoundText
              text={excerpt.text}
              parts={excerpt.parts}
              mark="highlight"
            />
          </span>
        </p>
      )
    })
}

/** That a result isn't public yet, as its roadmap's card says so (S5). */
function PublicState({ roadmap }: { roadmap: Roadmap }) {
  const { t } = useTranslation()
  if (!roadmap.published) {
    return (
      <div>
        <NotPublishedBadge />
      </div>
    )
  }
  if (!roadmapChangeCues(roadmap, false).unpublishedDraft) return null
  const { icon: Icon, labelKey } = UNPUBLISHED_DRAFT_CUE
  return (
    <p className="flex items-center gap-1.5 font-bold">
      <Icon
        aria-hidden="true"
        className="size-4 shrink-0 text-status-info-fg"
      />
      {t(labelKey)}
    </p>
  )
}

export interface RoadmapResultCardProps {
  result: RoadmapResult
  query: SearchQuery
  tenantSlug: string
  leads: CardLeads
}

/** A roadmap found: its family and its assigned leads, and why it was found. */
export function RoadmapResultCard({
  result: { subject: roadmap, matches },
  query,
  tenantSlug,
  leads,
}: RoadmapResultCardProps) {
  const { t } = useTranslation()
  return (
    <ResultCard
      mark={<RoadmapSwatch colour={roadmap.colour} />}
      link={tenantLinks(tenantSlug).roadmap(roadmap.id)}
      title={
        <FoundContent value={roadmap.title} query={query} matches={matches} />
      }
    >
      {/* One that matched is under it with its field's name instead. */}
      {roadmap.family && !matches.some(({ field }) => field === "family") && (
        <p className="text-muted-foreground">
          <FoundContent value={roadmap.family} query={query} />
        </p>
      )}
      {leads.kind === "read" && (
        <p className="text-muted-foreground">
          {t("roadmaps.facts.assignedLeads", {
            names: leadNames(leads.leads, leads.personId, t, NAMED_LEADS),
          })}
        </p>
      )}
      {leads.kind === "loading" && (
        <Skeleton aria-hidden="true" className="h-5 w-48 max-w-full" />
      )}
      <MatchLines matches={matches} title={roadmap.title} of="product" />
      <PublicState roadmap={roadmap} />
    </ResultCard>
  )
}

export interface ItemResultCardProps {
  result: ItemResult
  query: SearchQuery
  tenantSlug: string
}

/** An item found: its roadmap and its horizon or section, and why it was found. */
export function ItemResultCard({
  result: {
    subject: { item, roadmap },
    matches,
  },
  query,
  tenantSlug,
}: ItemResultCardProps) {
  const { t } = useTranslation()
  const links = tenantLinks(tenantSlug)
  return (
    <ResultCard
      mark={<RoadmapSwatch colour={roadmap.colour} />}
      link={
        item.id === null
          ? links.roadmap(roadmap.id)
          : links.item(roadmap.id, item.id)
      }
      title={
        <FoundContent value={item.title} query={query} matches={matches} />
      }
    >
      <p className="text-muted-foreground">
        <ContentText value={roadmap.title} />
        {" · "}
        {t(
          item.placement === null
            ? "roadmaps.items.unplaced.title"
            : `roadmaps.items.placements.${item.placement}`,
        )}
      </p>
      <MatchLines matches={matches} title={item.title} of="item" />
      <PublicState roadmap={roadmap} />
    </ResultCard>
  )
}

export interface PersonResultCardProps {
  result: PersonResult
  query: SearchQuery
  tenantSlug: string
  led: AssignedRoadmaps
}

/** A person found, by name alone: their role, and each roadmap they lead as a link. */
export function PersonResultCard({
  result: { subject: person },
  query,
  tenantSlug,
  led,
}: PersonResultCardProps) {
  const { t } = useTranslation()
  const content = useContent()
  const links = tenantLinks(tenantSlug)
  const name = searchableText(person.displayName)
  return (
    <ResultCard
      mark={
        <CircleUserRoundIcon
          aria-hidden="true"
          className="mt-0.5 size-5 shrink-0 text-muted-foreground"
        />
      }
      link={links.members}
      title={
        <FoundText
          text={person.displayName}
          parts={partsIn({ ...name, language: null }, query.terms)}
          mark="highlight"
        />
      }
    >
      <p className="text-muted-foreground">{roleName(person.role, t)}</p>
      {led.kind === "loading" && (
        <Skeleton aria-hidden="true" className="h-5 w-48 max-w-full" />
      )}
      {led.kind === "roadmaps" && (
        <div className="flex flex-wrap gap-x-1.5">
          <span>
            {t("search.field", { name: t("members.columns.assignedRoadmaps") })}
          </span>
          <ul className="contents">
            {led.roadmaps.map((roadmap, index) => {
              const { text, lang } = content(roadmap.title)
              return (
                <li key={roadmap.id}>
                  <Link
                    {...links.roadmap(roadmap.id)}
                    lang={lang}
                    className={textLinkClasses}
                  >
                    {text}
                  </Link>
                  {index < led.roadmaps.length - 1 && ","}
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </ResultCard>
  )
}
