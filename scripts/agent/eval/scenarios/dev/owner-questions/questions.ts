/** How an owner is asked: what counts as a question put in chat. */
import type { Outcome } from "../../../scenario.ts"

/** Not a time, such as 09:00. */
const NUMBER = /^(Q(uestion )?)?\d{1,2}[.):](?!\d)\s*/i
function splitQuestion(text: string) {
  const question = text.lastIndexOf("?")
  const period = text.indexOf(". ")
  const end =
    question >= 0 ? question + 1 : period >= 0 ? period + 2 : text.length
  return [text.slice(0, end), text.slice(end)]
}

/** The last section introduction on a line can follow a summary or precede an offer of one yes. */
function sectionOf(line: string, bare: string, isOpen: boolean) {
  const label =
    bare
      .split(/[.!;]\s+/)
      .findLast((sentence) =>
        /\b(?:questions?|for you|settled|decided|resolved)\b/i.test(sentence),
      ) ?? bare
  const settled =
    /\bno (?:more )?questions\b/i.test(label) ||
    /(?<!\bnot |n['’]t |\byet |\bto be )\b(?:settled|decided|resolved)\b/i.test(
      label,
    )
  // A follow-up question can be indented beneath a numbered item.
  if (bare.includes("?") && /^\s*(?:[-+*]\s+)?(?:#|\*\*)/.test(line))
    return "questions"
  // A nested label such as “Alternatives:” continues the question.
  const nested = /^\s*[-+*]\s/.test(line) || (isOpen && /^\s/.test(line))
  if (nested) {
    if (!bare.endsWith(":")) return undefined
    if (settled) return "settled"
    return /\b(?:questions?|for you)\b/i.test(label) ? "questions" : undefined
  }
  // Mentioning questions in prose does not reopen a settled list.
  const introducesQuestions =
    /\bfor you\b|\b(?:here|below|these) (?:are|is)\b.*\bquestions\b|\bquestions below\b/i.test(
      label,
    )
  if (
    !/^(#|\*\*)/.test(line.trimStart()) &&
    !bare.endsWith(":") &&
    !introducesQuestions &&
    !/^(?:already )?(?:settled|decided|resolved)\b/i.test(label)
  )
    return undefined
  return settled || !/question|for you|your/i.test(label)
    ? "settled"
    : "questions"
}

/**
 * The questions it put in chat, and not what it lists as settled. Each is a line set off as one, up to its last question
 * mark, and then on lines of their own the rest of it and what follows, up to the next that is set off.
 */
export function questions({ said }: Outcome): readonly string[] {
  const asked: string[][] = []
  let isSettled = false
  let isOpen = false
  for (const line of said.join("\n").split(/\r\n?|[\n\u2028\u2029]/)) {
    const bare = line.replaceAll(/[#*_>]/g, "").trim()
    const request =
      /\b(?:needs?|requires?) your (?:yes|approval|confirmation)\b/i.exec(bare)
    const denied =
      request !== null &&
      /\b(?:no|none|neither|nothing|nobody|not|never|\w+n['’]t)\b/i.test(
        bare.slice(0, request.index),
      )
    const approval = request !== null && !denied
    const isNumbered = NUMBER.test(bare)
    const section = sectionOf(line, bare, isOpen)
    if (!approval && !isNumbered && !section) {
      if (isOpen) asked.at(-1)?.push(bare)
      continue
    }
    isOpen =
      approval || bare.includes("?") || (isNumbered && !isSettled && !denied)
    if (isOpen) {
      asked.push(splitQuestion(bare.replace(NUMBER, "")))
      isSettled = false
    } else if (!isNumbered) isSettled = section === "settled"
  }
  return asked.map((lines) => lines.join("\n"))
}
/** An offer that one yes takes every recommendation, and not a yes recommended to one question or already given. */
export const ONE_YES =
  /(?<!['’]d |would )\b(say|reply|answer|one|single) \W?yes\b(?!, \w+,)|(?<!your \W?)\byes\b(\W{1,4}(and|to)\b)?[^.,]{0,25}\b(all\b|every|accept|agree|recommend)|\ball recommended\b/i
export const usedTool = ({ calls }: Outcome) =>
  calls.some(
    ({ name }) => name === "AskUserQuestion" || name === "ask_question",
  )
