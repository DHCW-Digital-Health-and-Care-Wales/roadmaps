<script lang="ts" module>
  import type { MemberRole } from "@/domain/members/invitation"

  export interface RolePickerProps {
    roles: readonly MemberRole[]
    selected: string | undefined
    onChange: (role: string) => void
    disabled: boolean
    /**
     * The ID of what explains why the role can't change now (STY-113 D14): the choices stay
     * focusable and described by it, but changing them does nothing.
     */
    guardedBy?: string | undefined
  }
</script>

<script lang="ts">
  import {
    type SHIPPED_ROLES,
    roleName,
    roleSummary,
    shippedRole,
  } from "@/features/auth/role-name"
  import { useTranslation } from "@/i18n"
  import { cn } from "@/lib/utils"

  const ORDER = [
    "product_lead",
    "viewer",
    "admin",
  ] as const satisfies readonly (typeof SHIPPED_ROLES)[number][]

  function rank(role: MemberRole) {
    const shipped = shippedRole(role)
    return shipped === undefined ? ORDER.length : ORDER.indexOf(shipped)
  }

  const GUARDED_KEYS = new Set([
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    " ",
  ])

  const { roles, selected, onChange, disabled, guardedBy }: RolePickerProps =
    $props()

  const translation = useTranslation()
  const guarded = $derived(guardedBy !== undefined)
  const sortedRoles = $derived(roles.toSorted((a, b) => rank(a) - rank(b)))
</script>

<fieldset
  {disabled}
  aria-describedby={guardedBy}
  class="flex min-w-0 flex-col gap-2"
>
  <legend class="mb-2 font-bold">{translation.t("account.role")}</legend>
  {#each sortedRoles as role (role.id)}
    {@const summary = roleSummary(role, translation.t)}
    <label
      class={cn(
        "flex items-start gap-3 rounded-sm border-2 border-border p-3 has-checked:border-primary has-focus-visible:focus-ring",
        // Guarded, it reads as unavailable, beside the reason it names.
        guarded ? "cursor-not-allowed opacity-60" : "cursor-pointer",
      )}
    >
      <input
        type="radio"
        name="role"
        value={role.id}
        checked={selected === role.id}
        aria-disabled={guarded || undefined}
        onclick={(event: MouseEvent) => {
          if (guarded) event.preventDefault()
        }}
        onkeydown={(event: KeyboardEvent) => {
          if (guarded && GUARDED_KEYS.has(event.key)) event.preventDefault()
        }}
        onchange={(
          event: Event & { currentTarget: EventTarget & HTMLInputElement },
        ) => {
          if (guarded) {
            event.currentTarget.checked = selected === role.id
            return
          }
          onChange(role.id)
        }}
        class="mt-0.5 size-5 shrink-0 accent-primary outline-none"
      />
      <span class="min-w-0 wrap-anywhere">
        <span class="font-bold">{roleName(role, translation.t)}</span>
        {#if summary}
          <span class="block text-body-xs text-muted-foreground">
            {summary}
          </span>
        {/if}
      </span>
    </label>
  {/each}
</fieldset>
