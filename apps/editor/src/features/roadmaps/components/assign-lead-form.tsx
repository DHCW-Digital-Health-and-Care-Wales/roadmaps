import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import type { Lead } from "@/domain/assignments/roadmap-assignments"

import { FormField } from "./form-field"

/**
 * Choosing a member to assign, or to add as a co-lead, from those who may be and aren't
 * yet: always from a neutral first choice, so nothing is assigned unchosen (D10). With
 * no one to choose, says why instead.
 */
export function AssignLeadForm({
  manageAll,
  candidates,
  noneEligible,
  chosen,
  busy,
  onChoose,
  onAssign,
}: {
  manageAll: boolean
  candidates: readonly Lead[]
  /** No member may be assigned at all, rather than all already are. */
  noneEligible: boolean
  chosen: string
  busy: boolean
  onChoose: (personId: string) => void
  onAssign: (from: HTMLElement | null) => void
}) {
  const { t } = useTranslation()
  const label = t(
    manageAll
      ? "roadmaps.assignedLeads.panel.assignLabel"
      : "roadmaps.assignedLeads.panel.addCoLeadLabel",
  )
  let body: ReactNode
  if (candidates.length === 0) {
    body = (
      <p>
        {t(
          noneEligible
            ? "roadmaps.assignedLeads.panel.noCandidates"
            : "roadmaps.assignedLeads.panel.allAssigned",
        )}
      </p>
    )
  } else {
    body = (
      <form
        noValidate
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          onAssign(event.nativeEvent.submitter)
        }}
      >
        <FormField
          id="assign-lead"
          label={label}
          hint={t("roadmaps.assignedLeads.panel.eligible")}
        >
          {(control) => (
            <NativeSelect
              {...control}
              value={chosen}
              disabled={busy}
              onChange={(event) => {
                onChoose(event.target.value)
              }}
            >
              <NativeSelectOption value="">
                {t("roadmaps.assignedLeads.panel.choose")}
              </NativeSelectOption>
              {candidates.map((member) => (
                <NativeSelectOption
                  key={member.personId}
                  value={member.personId}
                >
                  {member.displayName}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
        </FormField>
        <Button
          type="submit"
          variant="secondary"
          disabled={busy || chosen === ""}
          // Keeps focus while the change is made and once the choice resets after it.
          focusableWhenDisabled
          aria-busy={busy}
        >
          {t(
            manageAll
              ? "roadmaps.assignedLeads.panel.assign"
              : "roadmaps.assignedLeads.panel.addCoLead",
          )}
        </Button>
      </form>
    )
  }
  return (
    <section className="flex flex-col gap-2 border-t pt-4">
      {candidates.length === 0 && <h3 className="font-bold">{label}</h3>}
      {body}
    </section>
  )
}
