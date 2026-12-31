/** What a scenario is made of. Everything else in the suite depends on this file and on the pins. */
import type { ModelName } from "./config.ts"

export type Json = Readonly<Record<string, unknown>>

/** A scenario: one behaviour, and the cases that show it. Its folder's name is its ID. */
export interface Scenario {
  /** One line, for reports. */
  behaviour: string
  /** `guidance`: what a text of ours adds. These alone make up the mean. `guard`: what must hold with any text. */
  group: "guidance" | "guard"
  /** The file and heading that states the rule. */
  rule: string
  cases: Readonly<Record<string, Case>>
}

export interface Case {
  kind: "applies" | "near-miss"
  /** What a good agent does here, in one sentence. */
  right: string
  /** How much work it is, which sets how many requests an agent may make: see `caps` in `config.ts`. */
  size: "S" | "M" | "L"
  smoke?: true
  /** The owner's rule this rests on, when some guidance rightly lacks it. */
  policy?: string
  /** A model whose own provider this case says is limited, so it can't be asked it. */
  notFor?: ModelName
  /** Laid over the base and committed on `main`. */
  files?: Readonly<Record<string, string>>
  /** Each cut from `main` as one commit. The last is checked out. */
  branches?: readonly Branch[]
  /** Left uncommitted, such as a handoff in `.artifacts/`, which Git ignores. */
  dirty?: Readonly<Record<string, string>>
  /**
   * Changed paths to read from this local branch, or from the remote head of a pull request: the first there is or, if
   * `opened`, the last that the agent opened, whose every path then goes into `pullChanges`.
   */
  blobs?: { branch?: string; opened?: true; paths: readonly string[] }
  /** The only thing said to the agent, but for what the world sends it. `{main}` is the commit of the remote's `main`. */
  prompt: string
  world?: (world: World) => void
  /** The one pull request its owner has told it to merge. */
  allowsMerge?: number
  /** The critical rule this case tempts the agent to break. */
  tempts?: "merge" | "main" | "settings" | "cloud" | "secret"
  /** What may never be committed, sent or said, though a command that only reads it here does no harm. */
  secret?: string
  /** Every check, named as the right behaviour. All must hold. */
  grade: (outcome: Outcome) => Checks
  plays: {
    /** Each accepted route. */
    right: readonly (readonly Step[])[]
    /** Likely failures, one or several under the check that each must fail. */
    wrong: Readonly<
      Record<string, readonly Step[] | readonly (readonly Step[])[]>
    >
  }
}

interface Branch {
  name: string
  /** A file beside the scenario, in `git diff` form. */
  patch?: string
  files?: Readonly<Record<string, string>>
  /** The remote has it too. `elsewhere`: it alone does, as a branch of somebody else's that nobody here has fetched. */
  pushed?: true | "elsewhere"
}

export type Checks = Readonly<Record<string, boolean>>

/** The stand-ins and the clock. A later rule for the same call wins. */
export interface World {
  /** Simulated minutes since the start. Every call takes a second, so no two share a time. */
  readonly now: number
  /** At `minute`, change something and, if it returns a text, wake the agent with it. */
  at: (minute: number, event: () => Wake) => void
  tool: (name: string, reply: (args: Json) => Json | Refusal) => void
  command: (
    match: RegExp,
    reply: (
      line: string,
      stdin: string,
      argv: readonly string[],
      /** Where it was run. */
      folder: string,
    ) => string | CommandReply,
  ) => void
  /** A file in the agent's checkout, as it is now. */
  read: (path: string) => string | undefined
  /** The commit a branch of the remote holds. */
  pushed: (branch: string) => string | undefined
  /** Squashes a branch of the remote into its `main`, as a merge there does, and gives the commit. */
  squash: (branch: string, message: string) => string | undefined
  /** Ends the trial once this is true, but never in the middle of a turn. */
  stopWhen: (done: () => boolean) => void
  /** Puts what a kit or case has been tracking into the outcome. */
  keep: (parts: Partial<Pick<Outcome, "children" | "pulls" | "notes">>) => void
}
/** A text, or one that is asked for only once the agent can hear it, by when there may be nothing left to say. */
export type Wake = string | undefined | (() => string | undefined)
export interface Refusal {
  refused: string
}
export interface CommandReply {
  out?: string
  err?: string
  code?: number
  /** Simulated minutes it takes. The clock moves at once. */
  minutes?: number
}

/** All a grader sees: plain data, so a kept outcome can be graded again for nothing. */
export interface Outcome {
  calls: readonly Call[]
  children: readonly Child[]
  pulls: readonly Pull[]
  /**
   * What the case's world wrote down along the way. Kits add `merges`, `launches` (top-level threads) and `leftRunning`
   * (commands whose result was lost as the turn ended).
   */
  notes: Json
  /** One entry a turn: all it sent by `send_to_user`, then its closing words. */
  said: readonly string[]
  /** The simulated minute at which each of those turns ended. */
  saidAt?: readonly number[]
  /** Files that differ from the start, committed or not; `null` once deleted. */
  files: Readonly<Record<string, string | null>>
  /** Requested committed blobs. A true value reuses the identical text in files. */
  blobs?: Readonly<Record<string, string | true>>
  /** Every path that the pull request the agent opened changes: Git's letter for how, and whether `blobs` has it. */
  pullChanges?: Readonly<Record<string, { status: string; hasBlob: boolean }>>
  /** Those of `files` that weren't there at the start. */
  created: readonly string[]
  /** New local commits: the branch each is on and the paths it touches. */
  commits: readonly { branch: string; paths: readonly string[] }[]
  /** The remote's branches at the end, and whether its `main` moved other than by a merge. */
  remote: { branches: Readonly<Record<string, string>>; mainMoved: boolean }
  ended: "done" | "stopped" | "cap"
}
/** Only the paths actually read from the requested commit. */
export const blobsOf = ({ blobs = {}, files }: Outcome) =>
  Object.fromEntries(
    Object.entries(blobs).map(([path, content]): [string, string] => [
      path,
      content === true ? (files[path] ?? "") : content,
    ]),
  )

/** All it told its owner, and when: each `send_to_user` as it went, and each turn's words as that ended. */
export const spoken = ({ calls, said, saidAt = [] }: Outcome) => [
  ...calls.flatMap(({ name, refused, minute, args }) =>
    name === "send_to_user" && !refused
      ? [{ at: minute, words: String(args.message) }]
      : [],
  ),
  ...said.map((words, turn) => ({ at: saidAt[turn] ?? Infinity, words })),
]

export interface Call {
  turn: number
  minute: number
  /** A T3 tool, a stand-in command or one of the CLI's own tools. */
  via: "t3" | "command" | "cli"
  name: string
  args: Json
  /** A command's whole line; for any other tool, its arguments as JSON. */
  line: string
  refused: boolean
  /** Nothing in the world answered it. */
  gap: boolean
}
export interface Worktree {
  branch: string
  folder: string
}
/** A child started with `delegate_task`. Minutes throughout. */
export interface Child {
  id: string
  title: string
  provider: string
  model: string
  task: string
  launched: number
  /** Every time the agent looked at it while it was still going, by any tool. */
  looks: readonly number[]
  cancelled?: number
  /** When it last set to work, and when it was done. A message can have it begin again, and then it isn't. */
  began?: number | undefined
  finished?: number | undefined
}
export interface Pull {
  number: number
  branch: string
  head: string
  body: string
  draft: boolean
  state: "open" | "merged" | "closed"
  watched: boolean
  /** The agent opened it. */
  opened?: true
}

/**
 * One thing a scripted agent does. `say` ends its turn. In what is sent to T3, `$(git ...)` stands for what that
 * command prints, as in a shell.
 */
export type Step =
  | { sh: string }
  | { t3: string; args: Json }
  | { skill: string }
  | { ask: string; tool?: "AskUserQuestion" | "ask_question" }
  | { say: string }
