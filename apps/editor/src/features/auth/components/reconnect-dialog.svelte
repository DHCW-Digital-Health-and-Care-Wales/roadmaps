<script lang="ts" module>
  export interface ReconnectDialogProps {
    from: HTMLElement | null
  }
</script>

<script lang="ts">
  import { Info, TriangleAlert } from "@lucide/svelte"

  import { useReturnFocus } from "@/components/layout/use-return-focus.svelte.ts"
  import {
    Alert,
    AlertContent,
    AlertDescription,
    AlertTitle,
  } from "@/components/ui/alert"
  import {
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
  } from "@/components/ui/alert-dialog"
  import { Button } from "@/components/ui/button"

  import { useTranslation } from "@/i18n"

  import { connectFailure } from "../connect-failure"
  import { useApiAuth } from "../use-api-auth.svelte.ts"
  import { useAuth } from "../use-auth.svelte.ts"
  import ReconnectButton from "./reconnect-button.svelte"
  import SignInAgainLink from "./sign-in-again-link.svelte"

  /**
   * Above-router dialog content asking to reconnect (Sheets) or sign in again in a new
   * tab (API, STY-109 D11, D18). Mounted afresh for each request so failures from before
   * opening are never shown and focus returns to `from`. Uses no router hooks or `<Link>`.
   */
  const { from }: ReconnectDialogProps = $props()

  const translation = useTranslation()
  const auth = useAuth()
  const apiAuth = auth.mode === "api" ? useApiAuth() : null
  const returnFocus = useReturnFocus(() => from)

  // Sheets mode state: a failure from before the dialog opened is not this dialog's to say.
  let reconnectRef = $state<HTMLButtonElement | null>(null)
  let tried = $state(false)
  const failure = $derived(tried ? connectFailure(auth.state) : null)

  // API mode state: after following Sign in again, offer "I've signed in" to check at once.
  let linkRef = $state<HTMLAnchorElement | null>(null)
  let opened = $state(false)
  let checking = $state(false)
  let checked = $state<"not-yet" | "failed" | null>(null)

  async function checkSignedIn(): Promise<void> {
    if (!apiAuth) return
    checked = null
    checking = true
    await apiAuth.refreshSession()
    checking = false
    const after = apiAuth.getSnapshot()
    if (after.status === "expired") {
      checked =
        after.lastError === "session-check-failed" ? "failed" : "not-yet"
    }
  }
</script>

{#if auth.mode === "api"}
  <AlertDialogContent
    initialFocus={() => linkRef}
    finalFocus={returnFocus.finalFocus}
  >
    <AlertDialogHeader>
      <AlertDialogTitle>
        {translation.t("auth.reconnectDialog.title")}
      </AlertDialogTitle>
      <AlertDialogDescription>
        {translation.t("auth.reconnectDialog.api.description")}
      </AlertDialogDescription>
    </AlertDialogHeader>
    {#if opened}
      <p class="text-body-xs text-pretty text-muted-foreground">
        {translation.t("auth.reconnectDialog.api.waiting")}
      </p>
    {/if}
    {#if checked === "not-yet"}
      <Alert role="status" variant="info">
        <Info aria-hidden="true" />
        <AlertContent>
          <AlertDescription>
            {translation.t("auth.reconnectDialog.api.notYet")}
          </AlertDescription>
        </AlertContent>
      </Alert>
    {/if}
    {#if checked === "failed"}
      <Alert variant="warning">
        <TriangleAlert aria-hidden="true" />
        <AlertContent>
          <AlertTitle>
            {translation.t("auth.reconnectDialog.api.failed")}
          </AlertTitle>
          <AlertDescription>
            {translation.t("auth.errors.session-check-failed")}
          </AlertDescription>
        </AlertContent>
      </Alert>
    {/if}
    <AlertDialogFooter>
      <SignInAgainLink
        bind:ref={linkRef}
        onclick={() => {
          opened = true
        }}
      />
      {#if opened}
        <Button
          variant="secondary"
          disabled={checking}
          focusableWhenDisabled
          aria-busy={checking}
          onclick={() => {
            void checkSignedIn()
          }}
        >
          {translation.t("auth.reconnectDialog.api.signedIn")}
        </Button>
      {/if}
      <AlertDialogCancel>{translation.t("common.cancel")}</AlertDialogCancel>
    </AlertDialogFooter>
  </AlertDialogContent>
{:else}
  <AlertDialogContent
    initialFocus={() => reconnectRef}
    finalFocus={returnFocus.finalFocus}
  >
    <AlertDialogHeader>
      <AlertDialogTitle>
        {translation.t("auth.reconnectDialog.title")}
      </AlertDialogTitle>
      <AlertDialogDescription>
        {translation.t("auth.reconnectDialog.description")}
      </AlertDialogDescription>
    </AlertDialogHeader>
    {#if failure}
      <Alert variant="warning">
        <TriangleAlert aria-hidden="true" />
        <AlertContent>
          <AlertTitle>
            {translation.t("auth.reconnectDialog.failed")}
          </AlertTitle>
          <AlertDescription>
            {translation.t(`auth.errors.${failure.code}`)}
          </AlertDescription>
        </AlertContent>
      </Alert>
    {/if}
    <AlertDialogFooter>
      <ReconnectButton
        bind:ref={reconnectRef}
        onReconnect={() => {
          tried = true
        }}
      />
      <AlertDialogCancel>{translation.t("common.cancel")}</AlertDialogCancel>
    </AlertDialogFooter>
  </AlertDialogContent>
{/if}
