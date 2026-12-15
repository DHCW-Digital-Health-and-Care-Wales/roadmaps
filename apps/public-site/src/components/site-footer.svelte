<script lang="ts">
  import type { ResolvedPathname } from "$app/types"
  import logoImage from "../assets/dhcw-logo.png"
  import { slot, useLanguage, useStrings } from "../i18n"
  import { CONTENT_LICENCE, FEEDBACK_URL, REPO_URL } from "../lib/links"
  import { isPlainClick } from "../lib/plain-click"
  import { relativePathFor, withOrgFilter, type View } from "../lib/router"
  import {
    navigateTo,
    resolveDataPath,
    resolvePath,
    resolveViewPath,
    useSiteState,
  } from "../lib/router.svelte"
  import type { OrgFilter } from "../lib/types"
  import Sentence from "./sentence.svelte"

  type FooterLink =
    | {
        readonly key: string
        readonly href: string
        readonly label: string
        readonly kind: "external"
      }
    | {
        readonly key: string
        readonly href: ResolvedPathname
        readonly label: string
        readonly kind: "page" | "route"
      }
    | {
        readonly key: string
        readonly href: ResolvedPathname
        readonly relativeHref: string
        readonly label: string
        readonly kind: "app"
      }

  /**
   * Footer: feedback route, links to the accessibility statement and privacy
   * note, the code's licence and a link back to the GitHub repository, then the
   * content's licence, the Open Government Licence. On a roadmap
   * page (`dataSlug`) it also links to that roadmap's published JSON and to the
   * other layout (cards or list), keeping the organisation filter.
   */
  interface Props {
    dataSlug?: string | undefined
    view: View
    filter: OrgFilter
  }

  const { dataSlug, view, filter }: Props = $props()
  const language = useLanguage()
  const site = useSiteState()
  const strings = useStrings()
  const toList = $derived(view !== "list")

  const links = $derived.by<FooterLink[]>(() => {
    const lang = language.lang
    const list: FooterLink[] = [
      {
        key: "feedback",
        href: FEEDBACK_URL,
        label: strings.site.giveFeedback,
        kind: "external",
      },
      {
        key: "accessibility",
        href: resolvePath(lang, "accessibility"),
        label: strings.infoPages.accessibility.heading,
        kind: "route",
      },
      {
        key: "privacy",
        href: resolvePath(lang, "privacy"),
        label: strings.infoPages.privacy.heading,
        kind: "route",
      },
    ]

    if (dataSlug) {
      list.push({
        key: "data",
        href: resolveDataPath(dataSlug),
        label: strings.footer.roadmapData,
        kind: "page",
      })
      if (site.hasJs) {
        const nextView: View = toList ? "list" : "cards"
        const relativeBase = `${relativePathFor(lang, dataSlug)}${toList ? "?view=list" : ""}`
        list.push({
          key: "layout",
          href: resolveViewPath(lang, dataSlug, nextView, filter),
          relativeHref: withOrgFilter(relativeBase, filter),
          label: toList ? strings.footer.listView : strings.footer.cardView,
          kind: "app",
        })
      }
    }

    list.push(
      {
        key: "code-licence",
        href: `${REPO_URL}/blob/main/LICENSE`,
        label: strings.footer.codeLicence,
        kind: "external",
      },
      {
        key: "github",
        href: REPO_URL,
        label: strings.footer.onGitHub,
        kind: "external",
      },
    )
    return list
  })

  const licenceSentence = $derived(
    strings.footer.contentLicence({ licence: slot(licenceLink) }),
  )

  function handleLayoutSwitch(event: MouseEvent, relativeHref: string) {
    if (!isPlainClick(event)) return
    event.preventDefault()
    void navigateTo(relativeHref, { reset: false })
  }
</script>

{#snippet licenceLink()}
  <a
    href={CONTENT_LICENCE.url[language.lang]}
    target="_blank"
    rel="license external noreferrer"
    class="underline underline-offset-4 hover:no-underline"
  >
    {strings.footer.contentLicenceName}
  </a>
{/snippet}

<footer class="bg-nhs-wales-blue px-4 py-10 text-white sm:px-6">
  <div class="mx-auto max-w-content">
    <img
      src={logoImage}
      alt={strings.site.organisation}
      class="h-12 w-auto object-contain"
    />
    <nav aria-label={strings.footer.nav} class="mt-6">
      <ul class="flex flex-wrap gap-x-6 gap-y-2">
        {#each links as link (link.key)}
          <li>
            {#if link.kind === "external"}
              <a
                href={link.href}
                target="_blank"
                rel="external noreferrer"
                class="text-sm underline underline-offset-4 hover:no-underline"
              >
                {link.label}
              </a>
            {:else if link.kind === "page"}
              <a
                href={link.href}
                data-sveltekit-reload=""
                class="text-sm underline underline-offset-4 hover:no-underline"
              >
                {link.label}
              </a>
            {:else if link.kind === "app"}
              <a
                href={link.href}
                onclick={(event: MouseEvent) => {
                  handleLayoutSwitch(event, link.relativeHref)
                }}
                class="text-sm underline underline-offset-4 hover:no-underline"
              >
                {link.label}
              </a>
            {:else}
              <a
                href={link.href}
                class="text-sm underline underline-offset-4 hover:no-underline"
              >
                {link.label}
              </a>
            {/if}
          </li>
        {/each}
      </ul>
    </nav>
    <p class="mt-6 text-sm"><Sentence parts={licenceSentence} /></p>
    <p class="mt-2 text-sm text-white/80">
      {strings.site.organisationFooter}
    </p>
  </div>
</footer>
