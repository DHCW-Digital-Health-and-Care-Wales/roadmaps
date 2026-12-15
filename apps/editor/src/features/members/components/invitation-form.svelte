<script lang="ts" module>
  import type { CreateQueryResult } from "@tanstack/svelte-query"

  import type { MemberRole } from "@/domain/members/invitation"
  import type { Member } from "@/domain/members/member"

  import type { InvitationWrite } from "../use-invitation-write.svelte.ts"

  export interface InvitationFormProps {
    members: readonly Member[]
    roles: CreateQueryResult<MemberRole[]>
    write: InvitationWrite
  }
</script>

<script lang="ts">
  import { Alert, AlertContent, AlertDescription } from "@/components/ui/alert"
  import { Button } from "@/components/ui/button"
  import {
    DialogBody,
    DialogClose,
    DialogFooter,
    DialogForm,
  } from "@/components/ui/dialog"
  import { Input } from "@/components/ui/input"
  import {
    NativeSelect,
    NativeSelectOption,
  } from "@/components/ui/native-select"
  import { Skeleton } from "@/components/ui/skeleton"
  import { invitationEmail } from "@/domain/members/invitation"
  import { useSessionAction } from "@/features/auth/session-action.svelte.ts"
  import {
    useApiAuth,
    useSignInProviders,
  } from "@/features/auth/use-api-auth.svelte.ts"
  import FormField from "@/features/roadmaps/components/form-field.svelte"
  import { useTranslation } from "@/i18n"

  import ListLoadError from "./list-load-error.svelte"
  import RolePicker from "./role-picker.svelte"

  const { members, roles, write }: InvitationFormProps = $props()

  const translation = useTranslation()
  const { refreshProviders } = useApiAuth()
  const providers = useSignInProviders()

  const available = $derived(
    providers.current.status === "loaded" ? providers.current.providers : [],
  )
  let chosen = $state<string | undefined>(undefined)
  const provider = $derived(
    available.find((option) => option.id === chosen) ?? available[0],
  )
  let selected = $state<string | undefined>(undefined)
  const role = $derived(
    roles.data?.find((option) =>
      selected ? option.id === selected : option.systemKey === "product_lead",
    ),
  )
  let email = $state("")
  let inputEl = $state<HTMLInputElement | null>(null)
  let validate = $state(false)

  const domains = $derived(provider?.allowedEmailDomains ?? [])
  const address = $derived(invitationEmail(email, domains))
  const member = $derived(
    "email" in address
      ? members.find(({ management }) =>
          management?.emails.some((value) => {
            const known = invitationEmail(value, [])
            return "email" in known && known.email === address.email
          }),
        )
      : undefined,
  )
  const problem = $derived(write.problem)
  const fieldError = $derived(
    problem === "domain" || problem === "alreadyPending"
      ? problem
      : validate && "error" in address
        ? address.error
        : undefined,
  )
  const loading = $derived(
    providers.current.status === "loading" || roles.isPending,
  )

  $effect(() => {
    if (problem === "domain" || problem === "alreadyPending") {
      inputEl?.focus()
    }
  })

  const submit = useSessionAction(() => {
    if (!role || !provider || write.busy || roles.isError) return
    validate = true
    if ("error" in address) {
      inputEl?.focus()
      return
    }
    write.submit({
      create: { email: address.email, provider: provider.id, roleId: role.id },
    })
  })
</script>

<DialogForm
  novalidate
  onsubmit={(event: SubmitEvent) => {
    event.preventDefault()
    submit(event.submitter)
  }}
>
  <DialogBody>
    {#if problem && !fieldError}
      <Alert variant="warning">
        <AlertContent>
          <AlertDescription>
            {translation.t(`members.invite.${problem}`)}
          </AlertDescription>
        </AlertContent>
      </Alert>
    {/if}
    {#if providers.current.status === "unavailable"}
      <ListLoadError
        title={translation.t("members.invite.providersFailed")}
        retry={() => {
          void refreshProviders()
        }}
      />
    {/if}
    {#if available.length > 1}
      <FormField
        id="invite-provider"
        label={translation.t("members.invite.provider")}
      >
        {#snippet children(control)}
          <NativeSelect
            {...control}
            value={provider?.id}
            disabled={write.busy}
            onchange={(
              event: Event & {
                currentTarget: EventTarget & HTMLSelectElement
              },
            ) => {
              chosen = event.currentTarget.value
              write.reset()
            }}
          >
            {#each available as option (option.id)}
              <NativeSelectOption
                value={option.id}
                text={translation.t(`account.providers.${option.id}`)}
              />
            {/each}
          </NativeSelect>
        {/snippet}
      </FormField>
    {/if}
    <FormField
      id="invite-email"
      errorBelow
      label={translation.t("members.invite.email")}
      hint={domains.length > 0
        ? translation.t("members.invite.hint", {
            domains: new Intl.ListFormat(translation.language, {
              type: "disjunction",
            }).format(
              domains.map((domain) =>
                domain.startsWith("*.") ? domain.slice(1) : "@" + domain,
              ),
            ),
          })
        : undefined}
      error={fieldError
        ? translation.t(`members.invite.${fieldError}`)
        : undefined}
    >
      {#snippet children(control)}
        <Input
          {...control}
          bind:ref={inputEl}
          type="text"
          inputmode="email"
          autocomplete="off"
          spellcheck={false}
          value={email}
          disabled={write.busy}
          oninput={(
            event: Event & { currentTarget: EventTarget & HTMLInputElement },
          ) => {
            email = event.currentTarget.value
            if (problem) write.reset()
          }}
        />
      {/snippet}
    </FormField>
    {#if member}
      <Alert variant="warning">
        <AlertContent class="wrap-anywhere">
          <AlertDescription>
            {translation.t("members.invite.existing", {
              name: member.displayName,
            })}
          </AlertDescription>
        </AlertContent>
      </Alert>
    {/if}
    {#if loading}
      <div role="status">
        <span class="sr-only">{translation.t("members.invite.loading")}</span>
        <Skeleton class="h-24 w-full" />
      </div>
    {/if}
    {#if roles.isError}
      <ListLoadError
        title={translation.t("members.invite.rolesFailed")}
        retry={() => {
          void roles.refetch()
        }}
        busy={roles.isFetching}
      />
    {:else if roles.data}
      <RolePicker
        roles={roles.data}
        selected={role?.id}
        onChange={(roleId: string) => {
          selected = roleId
        }}
        disabled={write.busy}
      />
    {/if}
    {#if role?.systemKey === "product_lead"}
      <p class="text-body-xs text-muted-foreground">
        {translation.t("members.invite.assignment")}
      </p>
    {/if}
  </DialogBody>
  <DialogFooter>
    <Button
      type="submit"
      disabled={!role || roles.isError || !provider || write.busy}
      aria-busy={write.busy}
    >
      {translation.t("members.invite.create")}
    </Button>
    <DialogClose disabled={write.busy}>
      {translation.t("common.cancel")}
    </DialogClose>
  </DialogFooter>
</DialogForm>
