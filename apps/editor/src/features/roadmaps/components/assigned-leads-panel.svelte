<script lang="ts">
  import { SvelteSet } from "svelte/reactivity"

  import { Alert, AlertContent, AlertDescription } from "@/components/ui/alert"
  import { Button } from "@/components/ui/button"
  import {
    Dialog,
    DialogBody,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
  } from "@/components/ui/dialog"
  import { Skeleton } from "@/components/ui/skeleton"
  import type { Lead } from "@/domain/assignments/roadmap-assignments"
  import type { Roadmap } from "@/domain/roadmap/roadmap"
  import {
    useLeadWrite,
    type LeadResult,
  } from "@/features/assignments/use-lead-write.svelte.ts"
  import { useSessionAction } from "@/features/auth/session-action.svelte.ts"
  import { useTranslation } from "@/i18n"

  import ChangedTag from "../editing/changed-tag.svelte"
  import { usePendingChanges } from "../editing/pending-changes-context.svelte.ts"
  import { discardable } from "../editing/pending-changes-store"
  import { useFailureMessages } from "../failure-messages"
  import type { RoadmapLeads } from "../hooks/use-roadmap-leads.svelte.ts"
  import { leadName } from "../lead-names"
  import AssignLeadForm from "./assign-lead-form.svelte"
  import ContentText from "./content-text.svelte"
  import RoadmapsErrorState from "./roadmaps-error-state.svelte"
  import UnassignLeadQuestion from "./unassign-lead-question.svelte"

  interface AssignedLeadsPanelProps {
    tenantSlug: string
    /** The roadmap as read, with what the member may do with it. */
    roadmap: Roadmap
    /** The roadmap as shown, pending edits applied. */
    shown: Roadmap
    /** The public product lead has a pending edit. */
    productLeadChanged: boolean
    /** How many of the roadmap's changes are pending in the tab. */
    pendingCount: number
    /** The roadmap's leads, which the person may manage. */
    leads: RoadmapLeads
    onClose: () => void
    /** "Edit product details" was chosen: the panel closes and the roadmap dialog opens. */
    onEditDetails: () => void
    /** The person unassigned themselves, losing any pending edits (D7). */
    onLeft: (discarded: boolean) => void
    finalFocus: () => HTMLElement | boolean
  }

  /** A lead to unassign, asked first, with the control pressed. */
  interface Question {
    readonly lead: Lead
    readonly from: HTMLElement | null
  }

  /**
   * `Assigned leads` (STY-168 S2, D4 `3A2`, `3A5`, D10): a right-hand panel, a bottom sheet
   * on a phone, listing who can edit the roadmap, each change written as it is made. A
   * member who manages every roadmap's leads may assign any eligible member and unassign
   * any lead; a lead of the roadmap may add a co-lead and unassign only themselves, never
   * while a publish of their changes is under way. Each unassignment is asked first. Under
   * them, what the public site shows as the roadmap's product lead, which the leads never
   * change, with a way to edit it for a member who may. Pointer clicks outside never close
   * it, nor anything while a change is being made.
   */
  const {
    tenantSlug,
    roadmap,
    shown,
    productLeadChanged,
    pendingCount,
    leads,
    onClose,
    onEditDetails,
    onLeft,
    finalFocus,
  }: AssignedLeadsPanelProps = $props()

  const translation = useTranslation()
  const failures = useFailureMessages()
  const write = useLeadWrite(
    () => tenantSlug,
    () => roadmap,
  )
  const snapshot = usePendingChanges()
  const baseId = $props.id()

  let chosen = $state("")
  let result = $state<Exclude<LeadResult, { kind: "left" }> | null>(null)
  let question = $state<Question | null>(null)
  // Kept past `question = null` so the closing alert dialog returns focus to its opener.
  let questionFrom: HTMLElement | null = null
  let messageEl = $state<HTMLDivElement | null>(null)

  const publishingHint = $derived(`${baseId}-publishing`)
  const publishing = $derived(!discardable(snapshot.current, roadmap.id))
  const manageAll = $derived(leads.manageAll)
  const personId = $derived(leads.personId)
  const current = $derived(leads.leads)
  const assigned = $derived(
    new SvelteSet(current?.map((lead) => lead.personId)),
  )
  const candidates = $derived(
    leads.assignable?.filter((member) => !assigned.has(member.personId)) ?? [],
  )
  // A choice another change has since assigned, or made ineligible, is no choice.
  const candidate = $derived(
    candidates.find((member) => member.personId === chosen),
  )

  // A change can take away the control that made it, once the leads are read again (the
  // last candidate assigned, or the lead unassigned): focus then goes to what it came to,
  // never left on the panel itself.
  const focusTrigger = $derived({
    result,
    current,
    assignable: leads.assignable,
  })
  $effect(() => {
    const { result: currentResult } = focusTrigger
    const active = document.activeElement
    if (
      currentResult &&
      messageEl &&
      (!active?.isConnected ||
        active === document.body ||
        active.getAttribute("role") === "dialog")
    ) {
      messageEl.focus()
    }
  })

  function onResult(next: LeadResult) {
    if (next.kind === "left") {
      onLeft(next.discarded)
      return
    }
    question = null
    result = next
    if (next.kind === "assigned") chosen = ""
  }

  const assign = useSessionAction(() => {
    if (!candidate || write.busy) return
    result = null
    write.submit({ kind: "assign", lead: candidate }, onResult)
  })
  const unassign = useSessionAction(() => {
    if (!question || write.busy) return
    result = null
    write.submit({ kind: "unassign", lead: question.lead }, onResult)
  })

  function askUnassign(lead: Lead, from: HTMLElement) {
    questionFrom = from
    question = { lead, from }
  }
</script>

<Dialog
  open
  disablePointerDismissal
  onOpenChange={(next: boolean) => {
    if (!next && !write.busy) onClose()
  }}
>
  <DialogContent
    position="right"
    {finalFocus}
    closeLabel={translation.t("common.close")}
    closeDisabled={write.busy}
  >
    <DialogHeader>
      <DialogTitle>
        {translation.t("roadmaps.assignedLeads.panel.title")}
      </DialogTitle>
      <DialogDescription class="wrap-anywhere">
        <ContentText value={shown.title} />
      </DialogDescription>
    </DialogHeader>
    <DialogBody>
      <div bind:this={messageEl} tabindex="-1" class="outline-none">
        <!--
          Live explicitly, so it stays heard while an unassignment's question hides the
          panel behind it.
        -->
        <div role="status" aria-live="polite">
          {#if result && result.kind !== "problem"}
            <Alert variant="success" role="none">
              <AlertContent>
                <AlertDescription class="wrap-anywhere">
                  {translation.t(
                    `roadmaps.assignedLeads.panel.${result.kind}`,
                    {
                      name: result.name,
                    },
                  )}
                </AlertDescription>
              </AlertContent>
            </Alert>
          {/if}
        </div>
        {#if result?.kind === "problem"}
          {@const why = result.problem}
          <Alert variant={why.kind === "failed" ? "destructive" : "warning"}>
            <AlertContent>
              <AlertDescription class="wrap-anywhere">
                {#if why.kind === "failed"}
                  {failures.write("leads", why.error)}
                {:else if why.kind === "notEligible"}
                  {translation.t("roadmaps.assignedLeads.panel.notEligible", {
                    name: why.name,
                  })}
                {:else}
                  {translation.t(`roadmaps.assignedLeads.panel.${why.kind}`)}
                {/if}
              </AlertDescription>
            </AlertContent>
          </Alert>
        {/if}
      </div>
      <section aria-labelledby={`${baseId}-leads`} class="flex flex-col gap-3">
        <h3 id={`${baseId}-leads`} class="font-bold">
          {current === undefined
            ? translation.t("roadmaps.assignedLeads.panel.headingUncounted")
            : translation.t("roadmaps.assignedLeads.panel.heading", {
                total: current.length,
              })}
        </h3>
        {#if leads.problem}
          <!-- Over any leads still held from before, which may be out of date. -->
          <RoadmapsErrorState
            variant="alert"
            subject="assignments"
            error={leads.problem}
            onRetry={() => {
              leads.refetch()
            }}
            retrying={leads.fetching}
          />
        {/if}
        {#if current === undefined}
          {#if !leads.problem}
            <div role="status">
              <span class="sr-only">{translation.t("common.loading")}</span>
              <Skeleton aria-hidden="true" class="h-16 w-full" />
            </div>
          {/if}
        {:else if current.length === 0}
          <p>{translation.t("roadmaps.assignedLeads.panel.none")}</p>
        {:else}
          <ul class="flex flex-col border-t">
            {#each current as lead (lead.personId)}
              {@const self = lead.personId === personId}
              <li
                class="flex min-h-12 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b py-2"
              >
                <span class="wrap-anywhere">
                  {leadName(lead, personId, translation.t)}
                </span>
                {#if self}
                  <!-- Not while a publish of the person's changes is under way: they can't be discarded. -->
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={write.busy || publishing}
                    focusableWhenDisabled
                    aria-describedby={publishing ? publishingHint : undefined}
                    onclick={(
                      event: MouseEvent & {
                        currentTarget: EventTarget & HTMLButtonElement
                      },
                    ) => {
                      if (!publishing) askUnassign(lead, event.currentTarget)
                    }}
                  >
                    {translation.t(
                      "roadmaps.assignedLeads.panel.unassignMyself",
                    )}
                  </Button>
                {:else if !manageAll}
                  <span class="text-body-xs text-muted-foreground">
                    {translation.t("roadmaps.assignedLeads.panel.coLead")}
                  </span>
                {:else}
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={write.busy}
                    aria-label={translation.t(
                      "roadmaps.assignedLeads.panel.unassignNamed",
                      { name: lead.displayName },
                    )}
                    onclick={(
                      event: MouseEvent & {
                        currentTarget: EventTarget & HTMLButtonElement
                      },
                    ) => {
                      askUnassign(lead, event.currentTarget)
                    }}
                  >
                    {translation.t("roadmaps.assignedLeads.panel.unassign")}
                  </Button>
                {/if}
              </li>
            {/each}
          </ul>
        {/if}
        {#if publishing && current?.some((lead) => lead.personId === personId)}
          <p id={publishingHint} class="text-body-xs text-muted-foreground">
            {translation.t("roadmaps.assignedLeads.panel.publishing")}
          </p>
        {/if}
        <p class="text-body-xs text-muted-foreground">
          {translation.t(
            manageAll
              ? "roadmaps.assignedLeads.panel.adminNote"
              : "roadmaps.assignedLeads.panel.leadNote",
          )}
        </p>
      </section>
      {#if current !== undefined && leads.assignable}
        <AssignLeadForm
          {manageAll}
          {candidates}
          noneEligible={leads.assignable.length === 0}
          chosen={candidate ? chosen : ""}
          busy={write.busy}
          onChoose={(nextPersonId: string) => {
            chosen = nextPersonId
            result = null
          }}
          onAssign={assign}
        />
      {/if}
      <section
        aria-labelledby={`${baseId}-public`}
        class="mt-2 flex flex-col items-start gap-2 border-t pt-4"
      >
        <h3 id={`${baseId}-public`} class="font-bold">
          {translation.t("roadmaps.assignedLeads.panel.publicHeading")}
        </h3>
        <p class="flex flex-wrap items-center gap-2 wrap-anywhere">
          {translation.t("roadmaps.facts.productLead", {
            name:
              shown.productLead ?? translation.t("roadmaps.assignedLeads.none"),
          })}
          {#if productLeadChanged}
            <ChangedTag />
          {/if}
        </p>
        <p class="text-body-xs text-muted-foreground">
          {translation.t("roadmaps.assignedLeads.panel.publicNote")}
        </p>
        {#if roadmap.canEdit}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={write.busy}
            onclick={onEditDetails}
          >
            {translation.t("roadmaps.editDetails")}
          </Button>
        {/if}
      </section>
      {#if question}
        {@const askedLead = question.lead}
        <UnassignLeadQuestion
          lead={askedLead}
          self={askedLead.personId === personId}
          title={shown.title}
          others={(current ?? []).filter(
            (lead) => lead.personId !== askedLead.personId,
          )}
          {pendingCount}
          busy={write.busy}
          onConfirm={unassign}
          onClose={() => {
            question = null
          }}
          finalFocus={() =>
            questionFrom?.isConnected
              ? questionFrom
              : messageEl?.isConnected
                ? messageEl
                : false}
        />
      {/if}
    </DialogBody>
    <DialogFooter>
      <DialogClose variant="default" disabled={write.busy}>
        {translation.t("roadmaps.assignedLeads.panel.done")}
      </DialogClose>
    </DialogFooter>
  </DialogContent>
</Dialog>
