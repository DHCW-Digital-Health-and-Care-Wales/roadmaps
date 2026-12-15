<script lang="ts">
  import { ArrowLeft } from "@lucide/svelte"

  import { resolve } from "$app/paths"
  import { textLinkClasses } from "@/components/layout/text-link-classes"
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
  import { heldApiSessionOf } from "@/domain/auth/auth-client"
  import ContentText from "@/features/roadmaps/components/content-text.svelte"
  import { useChangedRoadmapCountInTab } from "@/features/roadmaps/editing/pending-changes-context.svelte.ts"
  import {
    useWorkspaceLinks,
    useWorkspaceTenant,
  } from "@/features/roadmaps/navigation/workspace-links.svelte.ts"
  import { formatDateAndTime, useTranslation } from "@/i18n"
  import { cn } from "@/lib/utils"

  import MembershipRoadmaps from "../components/membership-roadmaps.svelte"
  import SignInAgainLink from "../components/sign-in-again-link.svelte"
  import { useRequestDisconnect } from "../disconnect-request.svelte.ts"
  import { roleName, roleSummary } from "../role-name"
  import { useApiAuth } from "../use-api-auth.svelte.ts"
  import { useAuth } from "../use-auth.svelte.ts"
  import { useEditsAssignedOnly } from "../use-tenant-permission.svelte.ts"
  import LoadingPage from "./loading-page.svelte"

  /**
   * The Account page (STY-109, STY-170 Design 2C): who is signed in, their organisation and
   * role, with a Product Lead's assigned roadmaps beside it, over how they sign in beside
   * their sessions, with Sign out everywhere. In a member's workspace, or, with no
   * organisation, in the header-only shell.
   */
  const translation = useTranslation()
  const auth = useAuth()
  const apiAuth = useApiAuth()
  const signOut = useRequestDisconnect()
  const tenant = useWorkspaceTenant()
  const links = useWorkspaceLinks()
  const listsAssigned = useEditsAssignedOnly(
    () => tenant.current?.tenantSlug ?? null,
  )
  // Every tenant's, as signing out discards them all (STY-129 S3).
  const changedInTab = useChangedRoadmapCountInTab()

  let asking = $state(false)

  const id = $props.id()
  const expiredTitleId = `${id}-expired`
  const methodsTitleId = `${id}-methods`
  const sessionsTitleId = `${id}-sessions`

  const session = $derived(heldApiSessionOf(auth.state))
  const membership = $derived(tenant.current)
  const summary = $derived(
    membership ? roleSummary(membership.role, translation.t) : null,
  )
</script>

{#if auth.state.status === "expired"}
  <!--
    An expired session's page keeps its open work (ADR-018 Option 15), but the account's
    details wait for the person to sign in again.
  -->
  <section
    aria-labelledby={expiredTitleId}
    class="flex max-w-2xl flex-col items-start gap-4"
  >
    <h1 id={expiredTitleId} class="text-heading-xl">
      {translation.t("account.title")}
    </h1>
    <p class="text-pretty">{translation.t("account.expired")}</p>
    <SignInAgainLink />
  </section>
{:else if session}
  <div
    class={cn(
      "flex w-full flex-col gap-6",
      // Outside a workspace it sits in the header-only shell's centred column.
      !membership && "mx-auto max-w-130",
    )}
  >
    <p>
      <a
        href={membership ? links.current.home : resolve("/")}
        class={cn(textLinkClasses, "inline-flex items-center gap-1")}
      >
        <ArrowLeft aria-hidden="true" class="size-4" />
        {translation.t(membership ? "account.backToRoadmaps" : "account.back")}
      </a>
    </p>
    <h1 class="text-heading-xl">{translation.t("account.title")}</h1>
    <div class={cn("grid gap-6", membership && "md:grid-cols-2")}>
      <section
        aria-label={translation.t("account.profile")}
        class={cn(
          "flex flex-col gap-3 border bg-card p-6 text-card-foreground shadow-card-bar",
          membership && "md:col-span-2",
        )}
      >
        <h2 class="text-heading-m wrap-anywhere">{session.displayName}</h2>
        {#if membership}
          <!-- A Product Lead's roadmaps fill a second column (D6); anyone else's has one (D15). -->
          <div
            class={cn("grid gap-6", listsAssigned.current && "md:grid-cols-2")}
          >
            <div class="flex flex-col gap-3">
              <p>
                <ContentText value={membership.name} />
              </p>
              <dl class="flex flex-col gap-1">
                <dt class="text-body-xs font-bold text-muted-foreground">
                  {translation.t("account.role")}
                </dt>
                <dd class="text-body font-bold">
                  {roleName(membership.role, translation.t)}
                </dd>
                {#if summary}
                  <dd class="text-body-xs text-pretty text-muted-foreground">
                    {summary}
                  </dd>
                {/if}
              </dl>
            </div>
            {#if listsAssigned.current}
              <MembershipRoadmaps {membership} class="md:border-l md:pl-6" />
            {/if}
          </div>
        {:else}
          <p class="text-pretty">{translation.t("account.noOrganisation")}</p>
        {/if}
      </section>

      <!-- Each sign-in identity, with its own email (ADR-018 Who a person is). -->
      <section
        aria-labelledby={methodsTitleId}
        class="flex flex-col gap-3 border bg-card p-6 text-card-foreground shadow-card-bar"
      >
        <h2 id={methodsTitleId} class="text-heading-m">
          {translation.t("account.signInMethods")}
        </h2>
        <ul class="flex flex-col gap-3">
          {#each session.identities as identity (identity.id)}
            <li class="flex flex-col gap-0.5">
              <span class="font-bold">
                {translation.t(`account.providers.${identity.provider}`)}
              </span>
              <span class="wrap-anywhere">{identity.email}</span>
              <span class="text-body-xs text-muted-foreground">
                {identity.lastSignInAt === null
                  ? translation.t("account.neverSignedIn")
                  : translation.t(
                      "account.lastSignedIn",
                      formatDateAndTime(identity.lastSignInAt, translation.t),
                    )}
              </span>
            </li>
          {/each}
        </ul>
      </section>

      <!--
        The session's limits, Sign out (which asks first while changes are pending) and Sign
        out everywhere, calm on the page and red only in its question (STY-109 D19).
      -->
      <section
        aria-labelledby={sessionsTitleId}
        class="flex flex-col gap-3 border bg-card p-6 text-card-foreground shadow-card-bar"
      >
        <h2 id={sessionsTitleId} class="text-heading-m">
          {translation.t("account.sessions")}
        </h2>
        <p class="text-pretty">{translation.t("account.sessionLimits")}</p>
        <p class="text-pretty">
          {translation.t("account.signOutEverywhereHint")}
        </p>
        <!-- Wraps in a card half the page wide beside a wide navigation. -->
        <div class="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          <Button variant="secondary" onclick={signOut}>
            {translation.t("auth.api.signOut")}
          </Button>
          <Button
            variant="secondary"
            onclick={() => {
              asking = true
            }}
          >
            {translation.t("auth.api.signOutEverywhere")}
          </Button>
        </div>
        <AlertDialog
          open={asking}
          onOpenChange={(next: boolean) => {
            if (!next) asking = false
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {translation.t("account.signOutEverywhereQuestion.title")}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {changedInTab.current > 0
                  ? `${translation.t("account.signOutEverywhereQuestion.description")} ${translation.t("account.signOutEverywhereQuestion.discards", { count: changedInTab.current })}`
                  : translation.t(
                      "account.signOutEverywhereQuestion.description",
                    )}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <Button
                variant="destructive"
                onclick={() => {
                  asking = false
                  void apiAuth.signOutAll()
                }}
              >
                {translation.t("auth.api.signOutEverywhere")}
              </Button>
              <AlertDialogCancel>
                {translation.t("common.cancel")}
              </AlertDialogCancel>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </section>
    </div>
  </div>
{:else}
  <LoadingPage />
{/if}
