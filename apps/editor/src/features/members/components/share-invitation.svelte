<script lang="ts" module>
  import type { TenantMembership } from "@/domain/auth/api-session"
  import type {
    IssuedInvitation,
    MemberRole,
  } from "@/domain/members/invitation"

  export interface ShareInvitationProps {
    issued: IssuedInvitation
    tenant: TenantMembership
    sender: string
    role: MemberRole | undefined
    primary?: HTMLButtonElement | null
  }
</script>

<script lang="ts">
  import { Check } from "@lucide/svelte"

  import {
    Alert,
    AlertContent,
    AlertDescription,
    AlertTitle,
  } from "@/components/ui/alert"
  import { Checkbox } from "@/components/ui/checkbox"
  import { DialogBody, DialogClose, DialogFooter } from "@/components/ui/dialog"
  import { Input } from "@/components/ui/input"
  import { localise } from "@/domain/roadmap/localised-text"
  import { invitationLink } from "@/features/auth/invitation-token"
  import { roleName } from "@/features/auth/role-name"
  import FormField from "@/features/roadmaps/components/form-field.svelte"
  import { useTranslation } from "@/i18n"
  import { formatDateAndTime } from "@/i18n/format-date-time"

  import CopyButton from "./copy-button.svelte"

  const DIVIDER = "\n\n---\n\n"

  let {
    issued,
    tenant,
    sender,
    role,
    primary = $bindable(null),
  }: ShareInvitationProps = $props()

  const translation = useTranslation()
  let bilingual = $state(false)
  let fieldEl = $state<HTMLInputElement | null>(null)
  let previewEl: HTMLDivElement | null = null

  function attachPreview(node: HTMLDivElement) {
    previewEl = node
    return () => {
      previewEl = null
    }
  }

  function selectPreview() {
    if (previewEl) {
      window.getSelection()?.selectAllChildren(previewEl)
    }
  }

  const link = $derived(
    issued.token === null
      ? null
      : invitationLink(window.location, issued.token),
  )

  function message(language: "en" | "cy", invitationUrl: string) {
    const translate = translation.i18n.getFixedT(language)
    return translate("members.invite.text", {
      organisation: localise(tenant.name, language),
      role: role
        ? ` ${translate("members.invite.role", { role: roleName(role, translate) })}`
        : "",
      date: formatDateAndTime(issued.invitation.expiresAt, translate).date,
      name: sender,
      email: issued.invitation.email,
      invitationUrl,
    })
  }

  const english = $derived(link === null ? "" : message("en", link))
  const welsh = $derived(
    link !== null && bilingual ? message("cy", link) : null,
  )
  const text = $derived(welsh ? welsh + DIVIDER + english : english)
</script>

<DialogBody>
  {#if link === null}
    <p role="status">{translation.t("members.invite.recovery")}</p>
  {:else}
    <Alert variant="success" role="status">
      <Check aria-hidden="true" />
      <AlertContent class="wrap-anywhere">
        <AlertTitle>{translation.t("members.invite.once")}</AlertTitle>
        <AlertDescription>
          {translation.t("members.invite.only", {
            date: formatDateAndTime(issued.invitation.expiresAt, translation.t)
              .date,
            email: issued.invitation.email,
          })}
        </AlertDescription>
      </AlertContent>
    </Alert>
    <FormField id="invite-link" label={translation.t("members.invite.link")}>
      {#snippet children(control)}
        <Input
          {...control}
          bind:ref={fieldEl}
          readonly
          value={link}
          class="font-mono"
          onfocus={(
            event: FocusEvent & {
              currentTarget: EventTarget & HTMLInputElement
            },
          ) => {
            event.currentTarget.select()
          }}
        />
      {/snippet}
    </FormField>
    <CopyButton
      text={link}
      bind:buttonRef={primary}
      variant="default"
      label={translation.t("members.invite.copyLink")}
      select={() => {
        fieldEl?.focus()
        fieldEl?.select()
      }}
    />
    <div class="flex flex-col gap-2">
      <h3 class="font-bold">{translation.t("members.invite.message")}</h3>
      <label class="flex w-fit cursor-pointer items-center gap-2 text-body-xs">
        <Checkbox
          size="sm"
          checked={bilingual}
          onCheckedChange={(checked: boolean) => {
            bilingual = checked
          }}
        />
        {translation.t("members.invite.bilingual")}
      </label>
      <div
        {@attach attachPreview}
        class="border bg-muted p-3 text-body-xs wrap-anywhere whitespace-pre-wrap"
      >
        {#if welsh}<span lang="cy">{welsh}{DIVIDER}</span>{/if}<span lang="en">
          {english}
        </span>
      </div>
      {#key bilingual}
        <CopyButton
          variant="secondary"
          label={translation.t("members.invite.copyMessage")}
          {text}
          select={selectPreview}
        />
      {/key}
    </div>
  {/if}
</DialogBody>
<DialogFooter>
  {#if link === null}
    <DialogClose bind:ref={primary} variant="default">
      {translation.t("members.invite.done")}
    </DialogClose>
  {:else}
    <DialogClose variant="default">
      {translation.t("members.invite.done")}
    </DialogClose>
  {/if}
</DialogFooter>
