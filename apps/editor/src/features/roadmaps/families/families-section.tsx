import { PlusIcon } from "lucide-react"
import { use, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import { SidePanel } from "@/components/layout/side-panel"
import { Button } from "@/components/ui/button"
import { familyMembers } from "@/domain/roadmap/family-changes"
import type { Family } from "@/domain/roadmap/family"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { useTenantPermission } from "@/features/auth/use-tenant-permission"

import { useFocusNoticeOnClose } from "../editing/use-focus-notice-on-close"
import { useFamilyWriting } from "../hooks/use-family-changes"
import { useListsAdminRepository } from "../lists-admin-repository-context"
import { RoadmapScopeContext } from "../roadmap-scope"
import { AddFamilyForm } from "./add-family-form"
import { ChangeFamilyForm } from "./change-family-form"
import { FamiliesUnavailable } from "./families-unavailable"
import { FamilyEntry } from "./family-entry"
import { FamilyOutcomeNotice, type FamilyNotice } from "./family-outcome-notice"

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

/** One opening of the panel: each starts a form of its own. */
type Opening = Editing & { count: number }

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
  // Kept once the panel closes, which it shows until it has slid away.
  const [editing, setEditing] = useState<Opening | null>(null)
  const [open, setOpen] = useState(false)
  const [notice, setNotice] = useState<FamilyNotice | null>(null)
  const noticeRef = useRef<HTMLDivElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const outcome = useFocusNoticeOnClose(open, () => noticeRef.current)
  const writing = useFamilyWriting()
  // As it slides away too, so a second press can't write again.
  const busy = writing || !open

  const start = (next: Editing) => {
    // A write begun before the tab left this tenant and came back is still under way.
    if (writing) return
    setNotice(null)
    setEditing((last) => ({ ...next, count: (last?.count ?? 0) + 1 }))
    setOpen(true)
  }
  const close = (done: FamilyNotice | null) => {
    if (done) outcome.confirmed()
    setNotice(done)
    setOpen(false)
  }
  /** The control that opened the panel; the heading, once that has gone. */
  const returnTarget = () =>
    (editing && document.getElementById(openerId(editing))) ??
    headingRef.current
  const dismissNotice = () => {
    // The dwell clears it too, but never with focus inside, so it never moves focus.
    if (noticeRef.current?.contains(document.activeElement)) {
      returnTarget()?.focus({ preventScroll: true })
    }
    setNotice(null)
  }

  const panelForm = (opening: Opening) => {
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
      <SidePanel
        open={open}
        busy={busy}
        onClose={() => {
          close(null)
        }}
        finalFocus={() => outcome.finalFocus(returnTarget())}
        onOpenChangeComplete={outcome.onOpenChangeComplete}
      >
        {editing && panelForm(editing)}
      </SidePanel>
      {notice && (
        <FamilyOutcomeNotice
          ref={noticeRef}
          notice={notice}
          onDismiss={dismissNotice}
        />
      )}
    </section>
  )
}
