<script lang="ts">
  import { untrack } from "svelte"

  import { Button } from "../button"
  import {
    Dialog,
    DialogBody,
    DialogClose,
    DialogContent,
    DialogFooter,
    DialogForm,
    DialogHeader,
    DialogTitle,
  } from "./index"

  const {
    mode,
    closeLabel = "Close",
    closeDisabled = false,
    showCloseButton = true,
    position = "center",
    disablePointerDismissal = false,
    vetoClose = false,
    titleId,
    onOpenChange,
    onOpenChangeComplete,
  }: {
    mode:
      | "basic-dialog"
      | "form-dialog"
      | "scrollable-header"
      | "controlled-dialog"
      | "focus-return-dialog"
      | "bindable-dialog"
      | "focus-radio-checked"
      | "focus-radio-unchecked"
      | "focus-fieldset-disabled"
      | "focus-ancestor-hidden"
    closeLabel?: string
    closeDisabled?: boolean
    showCloseButton?: boolean
    position?: "center" | "right"
    disablePointerDismissal?: boolean
    vetoClose?: boolean
    titleId?: string | undefined
    onOpenChange?: (open: boolean) => void
    onOpenChangeComplete?: (open: boolean) => void
  } = $props()

  let dialogOpen = $state(
    untrack(() => mode === "controlled-dialog" || mode === "bindable-dialog"),
  )
  let openerEl = $state<HTMLButtonElement | null>(null)

  // jsdom applies no stylesheet: give `DialogHeader` the pinned header's overflow-y.
  function applyOverflowAuto(node: HTMLElement) {
    node.style.overflowY = "auto"
  }

  function applyDisplayNone(node: HTMLElement) {
    node.style.display = "none"
  }
</script>

{#if mode === "basic-dialog"}
  <Dialog open {onOpenChange}>
    <DialogContent {closeLabel} {closeDisabled} {showCloseButton} {position}>
      <DialogTitle>Title</DialogTitle>
    </DialogContent>
  </Dialog>
{:else if mode === "form-dialog"}
  <Dialog open>
    <DialogContent closeLabel="Close" initialFocus={false}>
      <DialogHeader>
        <DialogTitle>Title</DialogTitle>
      </DialogHeader>
      <DialogForm aria-label="Form">
        <DialogBody>
          <input aria-label="Field" />
        </DialogBody>
        <DialogFooter>
          <button type="submit">Done</button>
        </DialogFooter>
      </DialogForm>
    </DialogContent>
  </Dialog>
{:else if mode === "scrollable-header"}
  <Dialog open>
    <DialogContent closeLabel="Close">
      <DialogHeader {@attach applyOverflowAuto}>
        <DialogTitle id={titleId}>Remove “A long title”?</DialogTitle>
      </DialogHeader>
    </DialogContent>
  </Dialog>
{:else if mode === "controlled-dialog"}
  <button type="button">Outside</button>
  <Dialog
    open={dialogOpen}
    {disablePointerDismissal}
    onOpenChange={(next: boolean) => {
      onOpenChange?.(next)
      if (!next && !vetoClose) dialogOpen = false
    }}
    {onOpenChangeComplete}
  >
    <DialogContent closeLabel="Close">
      <DialogHeader>
        <DialogTitle>Controlled</DialogTitle>
      </DialogHeader>
      <DialogFooter>
        <DialogClose>Cancel</DialogClose>
      </DialogFooter>
    </DialogContent>
  </Dialog>
{:else if mode === "focus-return-dialog"}
  <Button
    bind:ref={openerEl}
    onclick={() => {
      dialogOpen = true
    }}
  >
    Open form
  </Button>
  <Dialog
    open={dialogOpen}
    onOpenChange={(next: boolean) => {
      dialogOpen = next
      onOpenChange?.(next)
    }}
    {onOpenChangeComplete}
  >
    <DialogContent closeLabel="Close" finalFocus={openerEl}>
      <DialogHeader>
        <DialogTitle>Edit</DialogTitle>
      </DialogHeader>
      <DialogBody>
        <input aria-label="Name" />
      </DialogBody>
      <DialogFooter>
        <DialogClose>Cancel</DialogClose>
      </DialogFooter>
    </DialogContent>
  </Dialog>
{:else if mode === "bindable-dialog"}
  <output data-testid="bound-open">{String(dialogOpen)}</output>
  <Dialog bind:open={dialogOpen}>
    <DialogContent closeLabel="Close">
      <DialogTitle>Bound</DialogTitle>
    </DialogContent>
  </Dialog>
{:else if mode === "focus-radio-checked"}
  <Dialog open>
    <DialogContent closeLabel="Close">
      <DialogTitle>Choose option</DialogTitle>
      <form>
        <label><input type="radio" name="opt" value="one" /> First</label>
        <label>
          <input type="radio" name="opt" value="two" checked /> Second
        </label>
      </form>
    </DialogContent>
  </Dialog>
{:else if mode === "focus-radio-unchecked"}
  <Dialog open>
    <DialogContent closeLabel="Close">
      <DialogTitle>Choose option</DialogTitle>
      <form>
        <label><input type="radio" name="opt" value="one" /> First</label>
        <label><input type="radio" name="opt" value="two" /> Second</label>
      </form>
    </DialogContent>
  </Dialog>
{:else if mode === "focus-fieldset-disabled"}
  <Dialog open>
    <DialogContent closeLabel="Close">
      <DialogTitle>Fieldset</DialogTitle>
      <form>
        <fieldset disabled>
          <input aria-label="Disabled field" />
          <button type="button">Disabled button</button>
        </fieldset>
        <input aria-label="Enabled field" />
      </form>
    </DialogContent>
  </Dialog>
{:else}
  <Dialog open>
    <DialogContent closeLabel="Close">
      <DialogTitle>Hidden ancestor</DialogTitle>
      <div {@attach applyDisplayNone}>
        <input aria-label="Hidden field" />
      </div>
      <input aria-label="Visible field" />
    </DialogContent>
  </Dialog>
{/if}
