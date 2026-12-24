import { PlusIcon } from "lucide-react"
import { use } from "react"
import { useTranslation } from "react-i18next"

import { SidePanel } from "@/components/layout/side-panel"
import { Button } from "@/components/ui/button"
import { familyMembers } from "@/domain/roadmap/family-changes"
import type { Family } from "@/domain/roadmap/family"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { useTenantPermission } from "@/features/auth/use-tenant-permission"

import { useListWriting } from "../hooks/use-list-write"
import { useListsAdminRepository } from "../lists-admin-repository-context"
import { RoadmapScopeContext } from "../roadmap-scope"
import {
  ListOutcomeNotice,
  type ListNotice,
} from "../shared-lists/list-notices"
import { useListPanel } from "../shared-lists/use-list-panel"
import { AddFamilyForm } from "./add-family-form"
import { ChangeFamilyForm } from "./change-family-form"
import { FamiliesUnavailable } from "./families-unavailable"
import { FamilyEntry } from "./family-entry"

const ADD_ID = "families-add"

export interface FamiliesSectionProps {
  /** `null` without a usable family list (S7). */
  families: readonly Family[] | null
  roadmaps: readonly Roadmap[]
}

/**
 * What the side panel adds or changes, with the list as it was when it opened, so a
 * refresh that drops the family or the list never takes a form away mid-write.
 */
type Editing =
  | { kind: "add"; families: readonly Family[] }
  | { kind: "change"; family: Family; families: readonly Family[] }

function changeId(family: Family): string {
  return `family-change-${family.id}`
}

/** The id of the control that opened the panel. */
function openerId(editing: Editing): string {
  return editing.kind === "add" ? ADD_ID : changeId(editing.family)
}

/**
 * The families (S1), each with Change, and Add above them, either opening the side panel
 * (STY-248); without a usable list, a note that they can't be changed (S7). What a write
 * did is said at the foot of the screen, where focus goes as the panel closes; closed
 * without one, focus returns to the control that opened it. A member whose role may not
 * edit the lists sees them read-only, with a note of who can (STY-133 S2); a panel already
 * open when a session check finds the role lost stays open, with what was typed, and
 * focus returns to the heading as it closes.
 */
export function FamiliesSection({ families, roadmaps }: FamiliesSectionProps) {
  const { t } = useTranslation()
  const tenantSlug = use(RoadmapScopeContext)
  const mayEdit = useTenantPermission(tenantSlug, "lists:edit")
  const bilingual = useListsAdminRepository(tenantSlug) !== null
  const writing = useListWriting("family")
  const {
    editing,
    open,
    busy,
    notice,
    noticeRef,
    headingRef,
    start,
    close,
    dismissNotice,
    panel,
  } = useListPanel<Editing, ListNotice>({ writing, openerId })

  const panelForm = (opening: NonNullable<typeof editing>) => {
    const form = {
      families: families ?? opening.families,
      available: families !== null,
      busy,
      onDone: close,
    }
    return opening.kind === "add" ? (
      <AddFamilyForm key={opening.count} bilingual={bilingual} {...form} />
    ) : (
      <ChangeFamilyForm
        key={opening.count}
        family={opening.family}
        roadmaps={roadmaps}
        open={open}
        {...form}
      />
    )
  }
  return (
    <section aria-labelledby="families-heading" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1.5">
          <h2
            id="families-heading"
            ref={headingRef}
            tabIndex={-1}
            className="text-heading-l outline-none focus-visible:focus-ring"
          >
            {t("roadmaps.families.heading")}
          </h2>
          {!mayEdit && (
            <p className="text-muted-foreground">
              {t("roadmaps.families.readOnly")}
            </p>
          )}
        </div>
        {mayEdit && families !== null && (
          <Button
            id={ADD_ID}
            variant="secondary"
            disabled={writing}
            onClick={() => {
              start({ kind: "add", families })
            }}
          >
            <PlusIcon data-icon="inline-start" aria-hidden="true" />
            {t("roadmaps.families.add")}
          </Button>
        )}
      </div>
      {families === null ? (
        <FamiliesUnavailable role="note" />
      ) : (
        <ul className="flex flex-col gap-4">
          {families.map((family) => (
            <li
              key={family.id}
              className="border bg-card p-4 text-card-foreground"
            >
              <FamilyEntry
                family={family}
                roadmaps={familyMembers(roadmaps, family.id)}
                change={
                  mayEdit
                    ? {
                        id: changeId(family),
                        disabled: writing,
                        onClick: () => {
                          start({ kind: "change", family, families })
                        },
                      }
                    : null
                }
              />
            </li>
          ))}
        </ul>
      )}
      <SidePanel {...panel}>{editing && panelForm(editing)}</SidePanel>
      {notice && (
        <ListOutcomeNotice
          ref={noticeRef}
          notice={notice}
          gone={t("roadmaps.families.notice.gone")}
          onDismiss={dismissNotice}
        />
      )}
    </section>
  )
}
