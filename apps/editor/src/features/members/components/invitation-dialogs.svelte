<script lang="ts" module>
  import type { CreateQueryResult } from "@tanstack/svelte-query"

  import type { TenantMembership } from "@/domain/auth/api-session"
  import type { MemberRole } from "@/domain/members/invitation"
  import type { Member } from "@/domain/members/member"

  import type { InvitationControls } from "./use-invitation-controls.svelte.ts"

  export interface InvitationDialogsProps {
    controls: InvitationControls
    tenant: TenantMembership
    sender: string
    members: readonly Member[]
    roles: CreateQueryResult<MemberRole[]>
    connected: boolean
  }
</script>

<script lang="ts">
  import {
    AlertDialog,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
  } from "@/components/ui/alert-dialog"
  import { Button } from "@/components/ui/button"
  import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
  } from "@/components/ui/dialog"
  import ContentText from "@/features/roadmaps/components/content-text.svelte"
  import { useTranslation } from "@/i18n"

  import InvitationForm from "./invitation-form.svelte"
  import ShareInvitation from "./share-invitation.svelte"

  const {
    controls,
    tenant,
    sender,
    members,
    roles,
    connected,
  }: InvitationDialogsProps = $props()

  const translation = useTranslation()
  let cancelButton = $state<HTMLButtonElement | null>(null)
</script>

{#if controls.question}
  {@const pending = controls.question}
  <AlertDialog
    open
    onOpenChange={(next: boolean) => {
      if (!next) controls.close()
    }}
  >
    <AlertDialogContent
      initialFocus={() => cancelButton}
      finalFocus={controls.returnFocus}
    >
      <AlertDialogHeader>
        <AlertDialogTitle class="wrap-anywhere">
          {translation.t("members.invite.confirm", { email: pending.email })}
        </AlertDialogTitle>
        <AlertDialogDescription>
          {translation.t("members.invite.replaces")}
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <Button
          disabled={controls.busy}
          onclick={(
            event: MouseEvent & {
              currentTarget: EventTarget & HTMLButtonElement
            },
          ) => {
            controls.confirm(event.currentTarget)
          }}
        >
          {translation.t("members.invite.send")}
        </Button>
        <AlertDialogCancel bind:ref={cancelButton} disabled={controls.busy}>
          {translation.t("common.cancel")}
        </AlertDialogCancel>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
{/if}

{#if controls.form || controls.issued}
  <Dialog
    open
    disablePointerDismissal
    onOpenChange={(next: boolean) => {
      if (!next) controls.close()
    }}
  >
    <DialogContent
      position="right"
      finalFocus={controls.returnFocus}
      closeLabel={translation.t("common.close")}
      closeDisabled={controls.busy}
      initialFocus={controls.issued ? () => controls.primaryButton : undefined}
    >
      <DialogHeader>
        <DialogTitle>
          {translation.t(
            controls.issued ? "members.invite.created" : "members.invite.title",
          )}
        </DialogTitle>
        {#if !controls.issued}
          <p class="wrap-anywhere text-muted-foreground">
            <ContentText value={tenant.name} />
          </p>
        {/if}
      </DialogHeader>
      {#if controls.issued}
        {@const issued = controls.issued}
        <ShareInvitation
          {tenant}
          {sender}
          {issued}
          bind:primary={() => controls.primaryButton, controls.setPrimaryButton}
          role={roles.data?.find(
            (role) => role.id === issued.invitation.roleId,
          )}
        />
      {:else}
        <InvitationForm
          members={connected ? members : []}
          {roles}
          write={controls.write}
        />
      {/if}
    </DialogContent>
  </Dialog>
{/if}
