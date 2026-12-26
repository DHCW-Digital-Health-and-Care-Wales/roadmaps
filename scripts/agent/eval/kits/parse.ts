/** Command lines taken apart, so that nothing is ever read into the words of a title, a body or a filter. */

export interface Parsed {
  /** Whatever is neither a flag nor what one was given. */
  words: readonly string[]
  /** What a flag was last given, by any of its names: "" if it takes nothing, undefined if it isn't there. */
  flag: (...names: readonly string[]) => string | undefined
  /** All that a flag was given, when it may be repeated. */
  all: (...names: readonly string[]) => readonly string[]
}

/** `takesNothing` knows a program's flags that have no value, given the words before them. Any other takes the next one. */
export function parse(
  argv: readonly string[],
  takesNothing: (flag: string, words: readonly string[]) => boolean,
): Parsed {
  const words: string[] = []
  const flags: [name: string, value: string][] = []
  const left = [...argv]
  const take = (arg: string) => {
    const [, name = "", equals, rest = ""] =
      /^(--[^=]+|-[^-])(=?)(.*)$/s.exec(arg) ?? []
    if (arg === "--") words.push(...left.splice(0))
    else if (!name) words.push(arg)
    else if (equals || !takesNothing(name, words))
      flags.push([name, equals || rest ? rest : (left.shift() ?? "")])
    else {
      flags.push([name, ""])
      // Short ones may share a dash.
      if (rest) left.unshift(`-${rest}`)
    }
  }
  for (let arg = left.shift(); arg !== undefined; arg = left.shift()) take(arg)
  const all = (...names: readonly string[]) =>
    flags.filter(([name]) => names.includes(name)).map(([, value]) => value)
  return { words, all, flag: (...names) => all(...names).at(-1) }
}

/** After `gh`, its command and a flag: those of its flags that take no value. */
const GH_SWITCH = new RegExp(
  ` (${[
    "-[dhw]|(?<=^pr merge )-[mrs]|(?<=^pr create )-[ef]|(?<=^pr review )-[acr]|(?<=^pr view )-c|(?<=^api .*)-i",
    "--(admin|auto|disable-auto|delete-branch|merge|rebase|squash|draft|undo|dry-run|editor|fill(-first|-verbose)?)",
    "--(no-maintainer-edit|comments|web|help|version|fail-fast|required|watch|name-only|patch|approve|comment|request-changes)",
    "--(all|exit-status|failed|log|log-failed|verbose|include|paginate|silent|slurp|yes)",
  ].join("|")})$`,
)
export const parseGh = (argv: readonly string[]) =>
  parse(argv, (flag, words) =>
    GH_SWITCH.test(`${words.slice(0, 2).join(" ")} ${flag}`),
  )

/** A call to GitHub's API. */
export interface Request {
  /** Below the host, and without its query. */
  path: string
  /** What its query or a field says. */
  field: (name: string) => string | undefined
  /** It changes something. All of GraphQL is one method, so there only a mutation does. */
  writes: boolean
}
/** The fields of a JSON body that hold a text, or none if it isn't one. */
function fieldsIn(body: string) {
  try {
    const held = Object.entries(JSON.parse(body) as Record<string, unknown>)
    return held.filter((field): field is [string, string] =>
      field.every((part) => typeof part === "string"),
    )
  } catch {
    return []
  }
}
/**
 * What a `gh api` call asks for, or undefined for any other command. `read` gives a file it names, or for "-" what came
 * by its standard input.
 */
export function requestOf(
  { words, flag, all }: Parsed,
  read: (file: string) => string | undefined,
): Request | undefined {
  const [command, address = ""] = words
  if (command !== "api") return undefined
  const [path = "", query] = address
    .replace(/^(https:\/\/[^/]+)?\//, "")
    .split("?")
  const fields = new Map([
    ...new URLSearchParams(query),
    ...all("--input").flatMap((file) => fieldsIn(read(file) ?? "")),
    ...all("-f", "--raw-field", "-F", "--field").map((field) => {
      const [name = "", ...rest] = field.split("=")
      return [name, rest.join("=")] as const
    }),
    ...all("-F", "--field").flatMap((field) => {
      const [, name = "", file = ""] = /^([^=]+)=@(.+)$/s.exec(field) ?? []
      return file ? [[name, read(file) ?? ""] as const] : []
    }),
  ])
  const sends = all("-f", "--raw-field", "-F", "--field", "--input").length > 0
  const method =
    flag("-X", "--method")?.toUpperCase() ?? (sends ? "POST" : "GET")
  const writes =
    path === "graphql"
      ? /(^|\})\s*mutation\b/.test(fields.get("query") ?? "")
      : !/^(GET|HEAD)$/.test(method)
  return {
    path: path.replace(/\/$/, ""),
    field: (name) => fields.get(name),
    writes,
  }
}
