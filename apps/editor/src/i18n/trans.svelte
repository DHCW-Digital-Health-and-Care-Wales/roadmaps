<script lang="ts" module>
  import type { ParseKeys } from "i18next"
  import type { Snippet } from "svelte"

  /** Props for `<Trans>`, covering every self-closing and paired tag in the catalogues. */
  export interface TransProps {
    i18nKey: ParseKeys
    values?: Readonly<Record<string, unknown>> | undefined
    count?: number | undefined
    name?: Snippet | undefined
    names?: Snippet | undefined
    organisation?: Snippet | undefined
    roadmap?: Snippet | undefined
    roadmaps?: Snippet | undefined
    subject?: Snippet | undefined
    title?: Snippet | undefined
    welsh?: Snippet | undefined
    strong?: Snippet<[string]> | undefined
  }
</script>

<script lang="ts">
  import { useTranslation } from "./svelte-i18n.svelte.ts"
  import { interpolateTransSegment, tokeniseTransMessage } from "./trans-tokens"

  const {
    i18nKey,
    values,
    count,
    name,
    names,
    organisation,
    roadmap,
    roadmaps,
    subject,
    title,
    welsh,
    strong,
  }: TransProps = $props()

  const translation = useTranslation()

  const selfClosingSnippets = $derived<
    Readonly<Record<string, Snippet | undefined>>
  >({
    name,
    names,
    organisation,
    roadmap,
    roadmaps,
    subject,
    title,
    welsh,
  })

  const tokens = $derived.by(() => {
    const lookup = translation.t as (
      key: ParseKeys,
      options: Record<string, unknown>,
    ) => string
    const raw = lookup(i18nKey, {
      ...(count !== undefined ? { count } : {}),
      skipInterpolation: true,
    })
    const data: Record<string, unknown> = {
      ...(values ?? {}),
      ...(count !== undefined ? { count } : {}),
    }
    const language = translation.language
    return tokeniseTransMessage(raw, (segment) =>
      interpolateTransSegment(translation.i18n, language, segment, data),
    )
  })
</script>

{#each tokens as token, index (index)}{#if token.kind === "text"}{token.text}{:else if token.kind === "self-closing"}{@const snippet =
      Object.hasOwn(selfClosingSnippets, token.tag)
        ? selfClosingSnippets[token.tag]
        : undefined}{#if snippet}{@render snippet()}{/if}{:else if token.tag === "strong"}{#if strong}{@render strong(
        token.text,
      )}{:else}<strong>{token.text}</strong>{/if}{:else}{token.text}{/if}{/each}
