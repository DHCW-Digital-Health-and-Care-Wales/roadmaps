<!-- @lint-as src/components/ui/fixture.svelte -->
<!-- Shared components follow every rule but one: a menu item may colour its highlight,
     which Bits UI shows through focus. Not app code: never imported or built. -->
<script lang="ts">
  import { cva } from "class-variance-authority"

  export const variantLink = cva("", { variants: { variant: { link: "text-primary" } } }) // ✗ use text-link
  export const variantRadius = cva("", { variants: { size: { xs: "rounded-[min(var(--radius-md),10px)]" } } }) // ✗ Arbitrary radius
</script>

<div class="focus:bg-accent focus:text-accent-foreground"></div>
<div class="focus-visible:focus-ring"></div>
<div class="focus-visible:ring-3"></div> <!-- ✗ Ad-hoc focus style -->
<div class="focus:outline-ring"></div> <!-- ✗ Ad-hoc focus style -->
<div class="focus-visible:focus-fill [&:focus-visible]:bg-muted"></div> <!-- ✗ Ad-hoc focus style -->
<div class="dark:aria-invalid:border-destructive"></div> <!-- ✗ dark: colour override -->
<div class="bg-neutral-900"></div> <!-- ✗ Unknown class detected: bg-neutral-900 -->
