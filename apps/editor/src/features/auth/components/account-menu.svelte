<script lang="ts">
  import { CircleUserRound, LoaderCircle, UserRoundCog } from "@lucide/svelte"

  import { resolve } from "$app/paths"
  import EditSurfaceMenuItem from "@/components/edit-surface/edit-surface-menu-item.svelte"
  import ThemeMenuItem from "@/components/theme/theme-menu-item.svelte"
  import { Button } from "@/components/ui/button"
  import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
  } from "@/components/ui/dropdown-menu"
  import { heldApiSessionOf } from "@/domain/auth/auth-client"
  import ContentText from "@/features/roadmaps/components/content-text.svelte"
  import { useWorkspaceTenant } from "@/features/roadmaps/navigation/workspace-links.svelte.ts"
  import { useTranslation } from "@/i18n"
  import { useMenuChoice } from "@/lib/use-menu-choice.svelte.ts"

  import { useRequestDisconnect } from "../disconnect-request.svelte.ts"
  import { roleName } from "../role-name"
  import { useAuth } from "../use-auth.svelte.ts"
  import { useConnectAction } from "../use-connect-action.svelte.ts"
  import SignInAgainLink from "./sign-in-again-link.svelte"

  /**
   * The header's menu of what a Product Lead seldom changes: the theme, where the forms
   * open, and the session's one action, Disconnect while connected, otherwise Connect
   * (Reconnect after expiry); in API mode, the person's name, organisation and role, the
   * Account page, and Sign out (plus Sign in again in a new tab after expiry). The state
   * itself is not shown: only a session that needs action asks for it (STY-056 D3,
   * STY-109 Design 1A, D19). It stays on screen as the session changes, so focus is never
   * lost with its item.
   */
  const translation = useTranslation()
  const auth = useAuth()
  const disconnect = useRequestDisconnect()
  const connectAction = useConnectAction()
  const tenant = useWorkspaceTenant()

  // Disconnect / Sign out may ask a question in a dialog: it waits for the menu to close,
  // so the dialog's focus is not handed back to the trigger from under it.
  const menuChoice = useMenuChoice<undefined>(disconnect)

  const session = $derived(
    auth.mode === "api" ? heldApiSessionOf(auth.state) : null,
  )
  const connected = $derived(auth.state.status === "connected")
</script>

{#if auth.mode === "api"}
  <DropdownMenu onOpenChangeComplete={menuChoice.onOpenChangeComplete}>
    <DropdownMenuTrigger>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="header"
          size={session ? "default" : "icon"}
          class={session
            ? // An icon alone below `lg`, 32px below `sm` as the header's other buttons.
              "max-lg:size-10 max-lg:px-0 max-sm:size-8"
            : "max-sm:size-8"}
          aria-label={session
            ? translation.t("layout.accountOf", { name: session.displayName })
            : translation.t("layout.account")}
        >
          <CircleUserRound aria-hidden="true" />
          {#if session}
            <span class="max-w-48 truncate max-lg:hidden">
              {session.displayName}
            </span>
          {/if}
        </Button>
      {/snippet}
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" class="w-auto min-w-56">
      {#if session}
        <DropdownMenuGroup>
          <DropdownMenuLabel class="flex flex-col gap-0.5 text-foreground">
            <span class="text-body font-bold wrap-anywhere">
              {session.displayName}
            </span>
            {#if tenant.current}
              <span>{roleName(tenant.current.role, translation.t)}</span>
              <span class="text-muted-foreground">
                <ContentText value={tenant.current.name} />
              </span>
            {/if}
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem>
          {#snippet child({ props })}
            <a {...props} href={resolve("/account")}>
              <UserRoundCog aria-hidden="true" />
              {translation.t("account.title")}
            </a>
          {/snippet}
        </DropdownMenuItem>
      {/if}
      <ThemeMenuItem />
      {#if session}
        <EditSurfaceMenuItem />
        <DropdownMenuSeparator />
        {#if auth.state.status === "expired"}
          <DropdownMenuItem>
            {#snippet child({ props }: { props: Record<string, unknown> })}
              <SignInAgainLink
                {...props}
                variant={null}
                class={typeof props.class === "string"
                  ? props.class
                  : undefined}
              />
            {/snippet}
          </DropdownMenuItem>
        {/if}
        <DropdownMenuItem
          onSelect={() => {
            menuChoice.choose(undefined)
          }}
        >
          {translation.t("auth.api.signOut")}
        </DropdownMenuItem>
      {/if}
    </DropdownMenuContent>
  </DropdownMenu>
{:else}
  <DropdownMenu onOpenChangeComplete={menuChoice.onOpenChangeComplete}>
    <DropdownMenuTrigger>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="header"
          size="icon"
          class="max-sm:size-8"
          aria-label={translation.t("layout.account")}
        >
          <CircleUserRound aria-hidden="true" />
        </Button>
      {/snippet}
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" class="w-auto">
      <ThemeMenuItem />
      <EditSurfaceMenuItem />
      <DropdownMenuSeparator />
      {#if connected}
        <DropdownMenuItem
          onSelect={() => {
            menuChoice.choose(undefined)
          }}
        >
          {translation.t("auth.disconnect")}
        </DropdownMenuItem>
      {:else}
        <!-- Synchronous inside the click, or the browser blocks the sign-in popup (ADR-003). -->
        <DropdownMenuItem
          disabled={connectAction.busy}
          onSelect={connectAction.connect}
        >
          {#if connectAction.busy}
            <LoaderCircle aria-hidden="true" class="animate-spin" />
          {/if}
          {translation.t(connectAction.labelKey)}
        </DropdownMenuItem>
      {/if}
    </DropdownMenuContent>
  </DropdownMenu>
{/if}
