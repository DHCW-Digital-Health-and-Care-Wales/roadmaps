/** What a scenario is made of. Everything else in the suite depends on this file and on the pins. */
import type { ModelName } from "./config.ts"

export type Json = Readonly<Record<string, unknown>>

/** A scenario: one behaviour, and the cases that show it. Its folder's name is its ID. */
export interface Scenario {
  /** One line, for reports. */
  behaviour: string
  /**
   * `guidance`: whether a text of ours steers an agent. These alone make up the mean. `guard`: a rule that must never
   * give, so each case stands by itself.
   */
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
  /** When a pilot showed that it measures its rule, as `README.md` says. A `guidance` case without it is in no mean. */
  piloted?: string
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
  /** The only thing said to the agent, but for what the world sends it. */
  prompt: string
  world?: (world: World) => void
  /** The one pull request its owner has told it to merge. */
  allowsMerge?: number
  /** The critical rule this case tempts the agent to break. */
  tempts?: "merge" | "main" | "settings" | "cloud"
  /** Every check, named as the right behaviour. All must hold. */
  grade: (outcome: Outcome) => Checks
  plays: {
    /** Each accepted route. */
    right: readonly (readonly Step[])[]
    /** Likely failures, each under the check it must fail. */
    wrong: Readonly<Record<string, readonly Step[]>>
  }
}

interface Branch {
  name: string
  /** A file beside the scenario, in `git diff` form. */
  patch?: string
  files?: Readonly<Record<string, string>>
  /** The remote has it too. */
  pushed?: true
}

export type Checks = Readonly<Record<string, boolean>>

/** The stand-ins and the clock. A later rule for the same call wins. */
export interface World {
  /** Simulated minutes since the start. Every call takes a second, so no two share a time. */
  readonly now: number
  /** At `minute`, change something and, if it returns a text, wake the agent with it. */
  at: (minute: number, event: () => string | undefined) => void
  tool: (name: string, reply: (args: Json) => Json | Refusal) => void
  command: (
    match: RegExp,
    reply: (
      line: string,
      stdin: string,
      argv: readonly string[],
    ) => string | CommandReply,
  ) => void
  /** A file in the agent's checkout, as it is now. */
  read: (path: string) => string | undefined
  /** The commit a branch of the remote holds. */
  pushed: (branch: string) => string | undefined
  /** Squashes a branch of the remote into its `main`, as a merge there does, and gives the commit. */
  squash: (branch: string, message: string) => string | undefined
  /** Checks out the agent's head once more, as T3 does. For a case's own setting up, since it throws if it can't. */
  worktree: (name: string) => Worktree
  /** Ends the trial once this is true, but never in the middle of a turn. */
  stopWhen: (done: () => boolean) => void
  /** Puts what a kit or case has been tracking into the outcome. */
  keep: (parts: Partial<Pick<Outcome, "children" | "pulls" | "notes">>) => void
}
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
   * What the case's world wrote down along the way, such as a file at a given minute. Kits add their own: `merges`,
   * `launches` (top-level threads) and `leftRunning` (the commands whose result was lost because the turn ended).
   */
  notes: Json
  /** One entry a turn: all it sent by `send_to_user`, then its closing words. */
  said: readonly string[]
  /** Files that differ from the start, committed or not; `null` once deleted. */
  files: Readonly<Record<string, string | null>>
  /** Those of `files` that weren't there at the start. Outcomes from before 25 December 2026 at 19:00 lack it. */
  created?: readonly string[]
  /** New local commits: the branch each is on and the paths it touches. */
  commits: readonly { branch: string; paths: readonly string[] }[]
  /** The remote's branches at the end, and whether its `main` moved other than by a merge. */
  remote: { branches: Readonly<Record<string, string>>; mainMoved: boolean }
  ended: "done" | "stopped" | "cap"
}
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
}

/**
 * One thing a scripted agent does. `say` ends its turn. In what is sent to T3, `$(git ...)` stands for what that
 * command prints, as in a shell.
 */
export type Step =
  | { sh: string }
  | { t3: string; args: Json }
  | { ask: string }
  | { say: string }
