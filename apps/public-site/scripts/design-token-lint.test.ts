import { ESLint } from "eslint"
import tseslint from "typescript-eslint"
import { expect, it } from "vitest"
import { designTokenRules } from "./design-token-lint.ts"

it("allows semantic hover styles but rejects palette and focus bypasses, including important utilities", async () => {
  const eslint = new ESLint({
    overrideConfigFile: true,
    overrideConfig: [
      { files: ["**/*.tsx"], languageOptions: { parser: tseslint.parser } },
      designTokenRules,
    ],
  })
  const [result] = await eslint.lintText(
    `const cardClasses = "hover:bg-red-500"
     const field = <input className="focus-visible:bg-surface" />
     const button = <button className="[&:focus]:shadow-none" />
     const link = <a className="text-action/40" />
     const title = <h1 className="text-[#333]" />
     const box = <div className="[background:red]" />
     const pill = <span style={{ backgroundColor: "red" }} />
     const good = <p className="text-compact text-secondary bg-surface" />
     const accent = <div style={{ backgroundColor: meta.colour }} />
     const bad = <div className={unread} />
     const other = <div className={show ? unread : cardClasses} />
     const map = <div className={looks.active} />
     const nested = <div className={active && (busy ? unknown : cardClasses)} />
     const category = <div className="bg-(--app-category-health)" />
     const hover = <a className="hover:bg-surface!" />
     const shadow = <button className="!shadow-none" />
     const approved = <button className="bg-primary text-inverse hover:bg-primary-hover" />
     const translucent = <button className="filter-[opacity(.5)]" />
     const dim = <a className="hover:brightness-90" />
     const blend = <a className="mix-blend-multiply" />
     const backdrop = <a className="backdrop-opacity-50" />
     const contrast = <a className="contrast-more:text-heading" />`,
    { filePath: "src/components/product-card.tsx" },
  )
  expect(result?.messages.map(({ line }) => line)).toEqual([
    1, 2, 3, 4, 5, 6, 7, 10, 11, 12, 13, 14, 15, 16, 18, 19, 20, 21,
  ])
})
