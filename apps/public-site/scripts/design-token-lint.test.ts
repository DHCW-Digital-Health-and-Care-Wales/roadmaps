import { ESLint } from "eslint"
import tseslint from "typescript-eslint"
import { expect, it } from "vitest"
import { designTokenRules } from "./design-token-lint.ts"

it("keeps styles in modules apart from decorative roadmap colours", async () => {
  const eslint = new ESLint({
    overrideConfigFile: true,
    overrideConfig: [
      { files: ["**/*.tsx"], languageOptions: { parser: tseslint.parser } },
      designTokenRules,
    ],
  })
  const [result] = await eslint.lintText(
    `import cardClasses from "./card.module.css"
     const card = <div className={cardClasses.card} />
     const raw = <div className="card" />
     const literal = <div className={"card"} />
     const pill = <span style={{ backgroundColor: "red" }} />
     const icon = <svg stroke="red" />
     const inherited = <svg stroke="currentColor" />
     const accent = <div style={{ backgroundColor: meta.colour }} />
     const bad = <div className={unread} />
     const other = <div className={show ? unread : cardClasses.card} />
     const map = <div className={looks.active} />
     const nested = <div className={active && (busy ? unknown : cardClasses.card)} />
     const template = <div className={\`card-\${cardClasses.size}\`} />
     const choice = <div className={show ? "raw" : cardClasses.card} />
     const joined = <div className={[cardClasses.card, "raw"].join(" ")} />
     const extra = <div className={show && "raw"} />
     const call = <div className={clsx("raw")} />
     const variant = <div className={view === "list" ? cardClasses.list : cardClasses.card} />
     const combined = <div className={[cardClasses.card, className].join(" ")} />
     const lookup = <div className={cardClasses[compact ? "compact" : "regular"]} />
     const suffix = <div className={cardClasses.card + " raw"} />
     const prefix = <div className={"raw " + cardClasses.card} />`,
    { filePath: "src/components/product-card.tsx" },
  )
  expect(result?.messages.map(({ line }) => line)).toEqual([
    3, 4, 5, 6, 9, 10, 11, 12, 13, 14, 15, 16, 17, 21, 22,
  ])
})
