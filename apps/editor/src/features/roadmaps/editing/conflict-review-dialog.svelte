<script lang="ts">
  import { Upload } from "@lucide/svelte"
  import type { Snippet } from "svelte"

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
  import { detailsOf } from "@/domain/roadmap/item-details"
  import { localise, type LocalisedText } from "@/domain/roadmap/localised-text"
  import {
    type Conflict,
    type EditableItemField,
    isChoiceField,
    type ItemTarget,
  } from "@/domain/roadmap/roadmap-changes"
  import { isRoadmapPlacement } from "@/domain/roadmap/roadmap-placement"
  import {
    formatCalendarDate,
    Trans,
    useLanguage,
    useTranslation,
  } from "@/i18n"

  import ContentText from "../components/content-text.svelte"
  import DetailList from "../components/detail-list.svelte"
  import FieldName from "../components/field-name.svelte"
  import ShownText from "../components/shown-text.svelte"
  import WrittenText from "../components/written-text.svelte"
  import { useOrganisations } from "../hooks/use-organisations.svelte.ts"
  import { showEnglishDetails } from "../localise-details"
  import { AS_PLAIN_WORDS } from "../plain-words"
  import { unmarked } from "../shown-content"
  import {
    describeOrganisations,
    type OpenConflict,
    type OpenFieldConflict,
    type OpenOrderConflict,
    type OpenRemovalConflict,
    removalFieldNotes,
  } from "./conflicts"
  import { type OrderLine, reviewedOrders } from "./order-review"
  import type { PageItem } from "./pending-types"
  import type { PublishAction } from "./pending-changes-store"
  import RemovedItems from "./removed-items.svelte"
  import { useDecisionFocus } from "./use-decision-focus.svelte.ts"
  import { useRoadmapChoices } from "./use-roadmap-choices.svelte.ts"

  interface ConflictReviewDialogProps {
    open: boolean
    onClose: () => void
    /** Called once the dialog has finished closing. */
    onClosed: () => void
    /** Where focus goes as the dialog closes: `true` back to what opened it. */
    finalFocus: () => HTMLElement | boolean
    action: PublishAction
    /** The fields, orders and removals still to decide, in page order. */
    conflicts: readonly OpenConflict[]
    /** The page's items, which an order's items are drawn from (`reviewedOrders`). */
    pageItems: readonly PageItem[]
    /** The edited items that are gone, as loaded. */
    removed: readonly ItemTarget[]
    /** Whether any change is still pending. */
    hasPendingChanges: boolean
    onKeepMine: (conflict: Conflict) => void
    onUseTheirs: (conflict: Conflict) => void
    /** "Publish changes", once every one is decided: closes the review to publish. */
    onPublish: () => void
  }

  /**
   * The review of a publish someone else's changes stopped (STY-026), in a dialog over
   * the page, which does not move (STY-052 D12): each field they changed that the
   * Product Lead also changed, each placement's order (STY-050) and each item removed
   * that they changed (STY-049 S6), to keep or give up one by one, focus starting on
   * the first's Keep mine and moving to the next's as each is decided (D18). Tags or
   * details that have gained Welsh versions can only be given up (STY-037 S22, STY-039
   * S19). Once every one is decided it names what was lost with removed items (D17) and
   * says so, with "Publish changes", focused, while anything is left to publish (D16), or
   * Close alone (D22).
   */
  const {
    open,
    onClose,
    onClosed,
    finalFocus,
    action,
    conflicts,
    pageItems,
    removed,
    hasPendingChanges,
    onKeepMine,
    onUseTheirs,
    onPublish,
  }: ConflictReviewDialogProps = $props()

  const translation = useTranslation()
  const language = useLanguage()
  const organisationsQuery = useOrganisations()
  // Always read `.data` unconditionally inside `$derived` for TanStack Svelte Query tracking.
  const organisations = $derived(organisationsQuery.data)
  const choices = useRoadmapChoices(() =>
    conflicts.some(
      (each) =>
        each.kind === "field" &&
        each.conflict.subject === "roadmap" &&
        isChoiceField(each.conflict.field),
    ),
  )

  const deciding = $derived(conflicts.length > 0)
  const choosing = $derived(
    conflicts.some(
      (each) => each.kind !== "field" || !each.conflict.gainedWelsh,
    ),
  )

  let publishEl = $state<HTMLButtonElement | null>(null)
  let closeEl = $state<HTMLButtonElement | null>(null)
  const focus = useDecisionFocus(
    () => conflicts,
    () => publishEl ?? closeEl,
  )

  const description = $derived.by(() => {
    const lines: string[] = [
      translation.t(`roadmaps.publish.notice.refused.nothing.${action}`),
    ]
    if (deciding && choosing) {
      lines.push(
        translation.t(`roadmaps.publish.notice.refused.choose.${action}`),
      )
    }
    return lines.join(" ")
  })

  function plainLead(leadSubject: LocalisedText | string): string {
    return translation.t("roadmaps.publish.notice.refused.targetLead", {
      subject:
        typeof leadSubject === "string"
          ? leadSubject
          : localise(leadSubject, language.current),
      ...AS_PLAIN_WORDS,
    })
  }

  function plainTarget(
    leadSubject: LocalisedText | string,
    fieldLabel: string,
  ): string {
    return `${plainLead(leadSubject)} ${fieldLabel}`
  }

  function keep(each: OpenConflict) {
    focus.decided(each.conflict)
    onKeepMine(each.conflict)
  }

  function useTheirs(each: OpenConflict) {
    focus.decided(each.conflict)
    onUseTheirs(each.conflict)
  }

  function organisationDescription(
    value: string,
    unknownCodes: readonly string[] = [],
  ): string {
    return [
      describeOrganisations(value, organisations, language.current),
      ...unknownCodes,
    ]
      .filter((each) => each !== "")
      .join(", ")
  }
</script>

{#snippet decisionButtons(
  each: OpenConflict,
  target: string,
  labels?: { keepMine: string; useTheirs: string },
)}
  {@const keepMineLabel =
    labels?.keepMine ??
    translation.t("roadmaps.publish.notice.refused.keepMine")}
  {@const useTheirsLabel =
    labels?.useTheirs ??
    translation.t("roadmaps.publish.notice.refused.useTheirs")}
  <div class="flex flex-wrap gap-3">
    <Button
      size="sm"
      bind:ref={() => focus.getKeepMine(each.key), focus.keepMineRef(each.key)}
      onclick={() => {
        keep(each)
      }}
    >
      {keepMineLabel} <span class="sr-only">{target}</span>
    </Button>
    <Button
      size="sm"
      variant="secondary"
      onclick={() => {
        useTheirs(each)
      }}
    >
      {useTheirsLabel} <span class="sr-only">{target}</span>
    </Button>
  </div>
{/snippet}

{#snippet targetHeading(
  leadSubject: LocalisedText | string,
  fieldLabel: string,
  field?: string,
)}
  {#if typeof leadSubject === "string"}
    {plainLead(leadSubject)}
  {:else}
    <Trans i18nKey="roadmaps.publish.notice.refused.targetLead">
      {#snippet subject()}
        <ContentText value={leadSubject} />
      {/snippet}
    </Trans>
  {/if}
  <FieldName {field} text={fieldLabel} />
{/snippet}

{#snippet conflictValueBox(label: string, body: Snippet)}
  <div class="flex flex-col gap-1 border border-border bg-card p-3">
    <dt class="font-bold">{label}</dt>
    <dd class="whitespace-pre-line">{@render body()}</dd>
  </div>
{/snippet}

{#snippet englishOrEmpty(value: string)}
  {#if value === ""}
    <i>{translation.t("roadmaps.publish.notice.refused.empty")}</i>
  {:else}
    <WrittenText written="en" text={value} />
  {/if}
{/snippet}

{#snippet shownItemValue(
  field: EditableItemField,
  value: string,
  unknownCodes: readonly string[] = [],
)}
  {#if field === "details"}
    {#if value === ""}
      <i>{translation.t("roadmaps.publish.notice.refused.empty")}</i>
    {:else}
      <DetailList
        details={showEnglishDetails(detailsOf(value), language.current)}
      />
    {/if}
  {:else if field === "placement"}
    {isRoadmapPlacement(value)
      ? translation.t(`roadmaps.items.placements.${value}`)
      : translation.t("roadmaps.items.unplaced.title")}
  {:else if field === "organisationIds"}
    {@render englishOrEmpty(organisationDescription(value, unknownCodes))}
  {:else}
    {@render englishOrEmpty(value)}
  {/if}
{/snippet}

{#snippet shownFieldValue(openConflict: OpenFieldConflict, value: string)}
  {@const conflict = openConflict.conflict}
  {#if conflict.subject === "item"}
    {@render shownItemValue(conflict.field, value)}
  {:else if isChoiceField(conflict.field)}
    <ShownText content={choices.describe(conflict.field, value)} />
  {:else if conflict.field === "lastUpdated"}
    {#if value === ""}
      <i>{translation.t("roadmaps.publish.notice.refused.empty")}</i>
    {:else}
      {formatCalendarDate(value, translation.t) ?? value}
    {/if}
  {:else if conflict.field === "productLead"}
    {#if value === ""}
      <i>{translation.t("roadmaps.publish.notice.refused.empty")}</i>
    {:else}
      {value}
    {/if}
  {:else}
    {@render englishOrEmpty(value)}
  {/if}
{/snippet}

{#snippet orderList(lines: readonly OrderLine[])}
  {#if lines.length === 0}
    <i>{translation.t("roadmaps.items.noneInPlacement")}</i>
  {:else}
    <ol class="flex list-decimal flex-col gap-1 pl-6">
      {#each lines as { key, title: lineTitle } (key)}
        <li class="wrap-break-word">
          <ContentText value={lineTitle} />
        </li>
      {/each}
    </ol>
  {/if}
{/snippet}

{#snippet fieldConflictItem(each: OpenFieldConflict)}
  {@const conflict = each.conflict}
  {@const leadSubject = each.item
    ? each.item.title
    : translation.t("roadmaps.productDetails.title")}
  {@const fieldLabel =
    conflict.subject === "item"
      ? translation.t(`roadmaps.edit.itemFields.${conflict.field}`)
      : translation.t(`roadmaps.edit.roadmapFields.${conflict.field}`)}
  {@const plain = plainTarget(leadSubject, fieldLabel)}
  <li class="flex flex-col gap-3 border-t border-border pt-4">
    <p class="font-bold">
      {@render targetHeading(
        leadSubject,
        fieldLabel,
        conflict.subject === "item" ? conflict.field : undefined,
      )}
    </p>
    <dl class="grid gap-3 sm:grid-cols-2">
      {#snippet yoursBody()}
        {@render shownFieldValue(each, each.yours)}
      {/snippet}
      {#snippet theirsBody()}
        {@render shownFieldValue(each, conflict.current)}
      {/snippet}
      {@render conflictValueBox(
        translation.t("roadmaps.publish.notice.refused.yours"),
        yoursBody,
      )}
      {@render conflictValueBox(
        translation.t("roadmaps.publish.notice.refused.theirs"),
        theirsBody,
      )}
    </dl>
    {#if conflict.gainedWelsh}
      <p>
        {translation.t(
          conflict.field === "details"
            ? "roadmaps.publish.notice.refused.welshDetails"
            : "roadmaps.publish.notice.refused.welshTags",
        )}
      </p>
      <div>
        <Button
          size="sm"
          variant="secondary"
          bind:ref={
            () => focus.getKeepMine(each.key), focus.keepMineRef(each.key)
          }
          onclick={() => {
            useTheirs(each)
          }}
        >
          {translation.t("roadmaps.publish.notice.refused.discardMine")}
          <span class="sr-only">{plain}</span>
        </Button>
      </div>
    {:else}
      {@render decisionButtons(each, plain)}
    {/if}
  </li>
{/snippet}

{#snippet removalConflictItem(each: OpenRemovalConflict)}
  {@const conflict = each.conflict}
  {@const target = localise(conflict.removal.item.title, language.current)}
  <li class="flex flex-col gap-3 border-t border-border pt-4">
    <p class="font-bold">
      <ContentText value={conflict.removal.item.title} />
    </p>
    <dl class="grid gap-3 sm:grid-cols-2">
      {#snippet yoursBody()}
        {translation.t("roadmaps.publish.notice.refused.removal.yours")}
      {/snippet}
      {#snippet theirsBody()}
        <dl class="flex flex-col gap-2">
          {#each conflict.fields as { field, current } (field)}
            {@const notes = removalFieldNotes(conflict, field)}
            <!-- prettier-ignore -->
            <div class="flex flex-col gap-0.5"><dt class="font-bold"><FieldName
              {field}
              text={translation.t(`roadmaps.edit.itemFields.${field}`)}
            /></dt><dd>{#if current === "" && !notes.unknownCodes}<i>{translation.t("roadmaps.publish.notice.refused.empty")}</i>{:else}{@render shownItemValue(field, current, notes.unknownCodes)}{/if}</dd>{#if notes.writtenHorizon !== undefined}<dd>{translation.t("roadmaps.publish.notice.refused.removal.writtenAs", { horizon: notes.writtenHorizon })}</dd>{/if}{#if notes.welsh !== undefined}{@const welshText = notes.welsh}<dd class="whitespace-pre-line"><Trans i18nKey="roadmaps.publish.notice.refused.removal.welsh">{#snippet welsh()}{#if welshText}<WrittenText written="cy" text={welshText} />{:else}<ShownText content={unmarked(translation.t("roadmaps.publish.notice.refused.empty"))} />{/if}{/snippet}</Trans></dd>{/if}</div>
          {/each}
        </dl>
      {/snippet}
      {@render conflictValueBox(
        translation.t("roadmaps.publish.notice.refused.yours"),
        yoursBody,
      )}
      {@render conflictValueBox(
        translation.t("roadmaps.publish.notice.refused.theirs"),
        theirsBody,
      )}
    </dl>
    {@render decisionButtons(each, target, {
      keepMine: translation.t(
        "roadmaps.publish.notice.refused.removal.removeAnyway",
      ),
      useTheirs: translation.t(
        "roadmaps.publish.notice.refused.removal.keepItem",
      ),
    })}
  </li>
{/snippet}

{#snippet orderConflictItem(each: OpenOrderConflict)}
  {@const conflict = each.conflict}
  {@const leadSubject = translation.t(
    `roadmaps.items.placements.${conflict.placement}`,
  )}
  {@const fieldLabel = translation.t(
    "roadmaps.publish.notice.refused.orderField",
  )}
  {@const plain = plainTarget(leadSubject, fieldLabel)}
  {@const orders = reviewedOrders(conflict, pageItems)}
  <li class="flex flex-col gap-3 border-t border-border pt-4">
    <p class="font-bold">
      {@render targetHeading(leadSubject, fieldLabel)}
    </p>
    <dl class="grid gap-3 sm:grid-cols-2">
      {#snippet yoursBody()}
        {@render orderList(orders.yours)}
      {/snippet}
      {#snippet theirsBody()}
        {@render orderList(orders.theirs)}
      {/snippet}
      {@render conflictValueBox(
        translation.t("roadmaps.publish.notice.refused.yourOrder"),
        yoursBody,
      )}
      {@render conflictValueBox(
        translation.t("roadmaps.publish.notice.refused.currentOrder"),
        theirsBody,
      )}
    </dl>
    {@render decisionButtons(each, plain)}
  </li>
{/snippet}

<Dialog
  {open}
  onOpenChange={(next: boolean) => {
    if (!next) onClose()
  }}
  onOpenChangeComplete={(next: boolean) => {
    if (!next) onClosed()
  }}
>
  <DialogContent
    initialFocus={() => focus.firstOpen() ?? true}
    {finalFocus}
    closeLabel={translation.t("common.close")}
  >
    <DialogHeader>
      <DialogTitle>
        {translation.t(
          deciding || removed.length === 0
            ? "roadmaps.publish.notice.refused.title"
            : "roadmaps.publish.notice.refused.partialTitle",
        )}
      </DialogTitle>
      <DialogDescription>{description}</DialogDescription>
    </DialogHeader>
    <DialogBody>
      {#if deciding}
        <ul class="flex flex-col gap-4">
          {#each conflicts as each (each.key)}
            {#if each.kind === "order"}
              {@render orderConflictItem(each)}
            {:else if each.kind === "removal"}
              {@render removalConflictItem(each)}
            {:else}
              {@render fieldConflictItem(each)}
            {/if}
          {/each}
        </ul>
      {:else}
        <RemovedItems {removed} {hasPendingChanges} />
        <p class="font-bold">
          {translation.t(
            hasPendingChanges
              ? `roadmaps.publish.notice.refused.decided.${action}`
              : `roadmaps.publish.notice.refused.nothingLeft.${action}`,
          )}
        </p>
      {/if}
    </DialogBody>
    <DialogFooter>
      {#if !deciding && hasPendingChanges}
        <Button bind:ref={publishEl} onclick={onPublish}>
          <Upload data-icon="inline-start" aria-hidden="true" />
          {translation.t(`roadmaps.publish.action.${action}`)}
        </Button>
      {/if}
      <DialogClose
        bind:ref={closeEl}
        variant={!deciding && !hasPendingChanges ? "default" : "secondary"}
      >
        {translation.t("common.close")}
      </DialogClose>
    </DialogFooter>
  </DialogContent>
</Dialog>
