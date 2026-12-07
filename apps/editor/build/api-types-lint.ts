/**
 * Only `src/infrastructure/` may import `@roadmaps/api-types`, the API's generated types
 * and schemas (ADR-017, STY-092 amendments): the rest of the editor sees the domain and
 * `AppError` alone. Every import block outside infrastructure forbids `apiTypesImport`,
 * through both of `build/layering-lint.ts`'s import rules.
 */
import type { PatternRestriction } from "./layering-lint.ts"

/**
 * A specifier that reaches the package: any with an `api-types` segment, so its name, a
 * subpath of it, every spelling of a path into its folder (`packages/./api-types`,
 * `packages//api-types`) and each with a query or fragment, as Vite reads one. No folder
 * of the editor's own takes that name.
 */
export const apiTypesImport: PatternRestriction = {
  regex: String.raw`(?:^|/)api-types(?:[/?#]|$)`,
  message:
    "Only src/infrastructure/ may import @roadmaps/api-types, the API's generated types and schemas (ADR-017).",
}
