import { createRequire } from "node:module"

const require = createRequire(import.meta.url)

type TokenFile = Record<string, unknown>

export const sources = {
  colours:
    require("dhcw-design-system/src/tokens/colours.tokens.json") as TokenFile,
  spacing:
    require("dhcw-design-system/src/tokens/spacing.tokens.json") as TokenFile,
  typography:
    require("dhcw-design-system/src/tokens/typography.tokens.json") as TokenFile,
}

const manifest = require("./package.json") as {
  devDependencies: { "dhcw-design-system": string }
}
const upstream = require("dhcw-design-system/package.json") as {
  version: string
}
export const pin = manifest.devDependencies["dhcw-design-system"]
if (!/^\d+\.\d+\.\d+$/.test(pin) || upstream.version !== pin) {
  throw new Error(
    `Expected an exact dhcw-design-system pin, got ${pin} (installed ${upstream.version})`,
  )
}

// Keep the upstream names intact. In particular, equal colours are not aliases.
export const selected = {
  colours: [
    "nhswales-primary-text-colour",
    "nhswales-secondary-text-colour",
    "nhswales-exceptional-text-colour",
    "nhswales-blue-text-colour",
    "nhswales-link-colour",
    "nhswales-link-hover-colour",
    "nhswales-link-active-colour",
    "nhswales-link-visited-colour",
    "nhswales-primary-button",
    "nhswales-primary-button-shadow",
    "nhsw-colour-button-primary-hover",
    "nhsw-colour-button-primary-active",
    "nhswales-secondary-button",
    "nhsw-colour-button-secondary-hover",
    "nhswales-delete-button",
    "nhsw-colour-button-delete-hover",
    "nhswales-page-background-white",
    "nhswales-page-background-grey",
    "nhswales-page-background-blue",
    "nhswales-primary-border-colour",
    "nhswales-secondary-border-colour",
    "nhswales-grey-border-colour",
    "nhsw-colour-choice-hover-ring",
    "nhswales-focus-colour",
    "nhswales-focus-text-colour",
    "nhsw-colour-warning-callout-background",
    "nhsw-colour-input-text",
    "nhsw-colour-input-placeholder",
    "nhsw-colour-input-background",
    "nhsw-colour-input-border",
    "nhsw-colour-input-border-hover",
    "nhsw-colour-input-focus",
    "nhsw-colour-input-invalid",
    "nhsw-colour-site-header-background",
    "nhsw-colour-site-header-border",
    "nhsw-colour-site-footer-background",
    "nhsw-colour-site-footer-border",
    ...["grey", "blue", "green", "yellow", "red", "pink"].flatMap((colour) => [
      `nhsw-colour-tag-${colour}-background`,
      `nhsw-colour-tag-${colour}-text`,
    ]),
  ],
  spacing: [
    ...[4, 8, 12, 16, 20, 24, 32, 40, 48].map(
      (size) => `nhsw-space-${String(size)}`,
    ),
    "nhsw-page-width",
    "nhsw-page-width-wide",
    "nhsw-gutter",
    "nhsw-gutter-desktop",
    "nhsw-container-margin-mobile",
    "nhsw-container-margin-desktop",
    "nhsw-form-group-margin-mobile",
    "nhsw-form-group-margin-tablet",
    "nhsw-section-gap",
    "nhsw-section-gap-tablet",
  ],
  typography: [
    "nhsw-font-family-base",
    "nhsw-font-family-monospace",
    "nhsw-font-weight-regular",
    "nhsw-font-weight-bold",
    "nhsw-font-weight-extrabold",
    ...["h1", "h2", "h3", "h4", "h5", "body"]
      .flatMap((role) => [role, `${role}-mobile`])
      .concat("body-small", "body-extra-small")
      .flatMap((role) => [
        `nhsw-font-size-${role}`,
        `nhsw-line-height-${role}`,
      ]),
  ],
}
