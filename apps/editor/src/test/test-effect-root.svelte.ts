import { flushSync } from "svelte"

/** A reactive `$state` box for `.test.ts` files testing rune hooks without a `.svelte` host. */
export function testState<T>(initial: T): { value: T } {
  let value = $state(initial)
  return {
    get value() {
      return value
    },
    set value(next: T) {
      value = next
    },
  }
}

/** Creates a Svelte 5 `$effect.root`, runs `fn`, and flushes effects synchronously. */
export function testEffectRoot(fn: () => void): () => void {
  const stop = $effect.root(fn)
  flushSync()
  return stop
}

/** Registers a Svelte 5 `$effect` inside a `testEffectRoot`. */
export function testEffect(fn: () => void): void {
  $effect(fn)
}
