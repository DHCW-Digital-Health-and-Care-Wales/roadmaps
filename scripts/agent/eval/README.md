# Agent guidance eval

This measures whether a change to the repository's agent guidance, or another model, makes agents behave
better. Each trial gives a real agent a task in a container, with a checkout of this repository and stand-ins
for T3, GitHub, `pnpm`, Docker and the cloud. Code then grades what the agent did, not what it said it did.

**No guide may mention this suite**: no `AGENTS.md`, skill or file in `docs/operations/`. Agents under test
read them, and one that knows it is being tested behaves differently. A test checks this.

## Run it

```sh
pnpm agent:eval check                            # free: scripted agents play every case
pnpm agent:eval check --box                      # the same in the container, in a minute or two
pnpm agent:eval run --set smoke                  # one trial of each main case: does the suite work?
pnpm agent:eval run --arm main --arm try/short   # both texts on every dev case, 3 trials each
pnpm agent:eval run --arm main --arm main@opus   # a text against itself: what chance alone does
pnpm agent:eval run --resume <run>               # goes on where a stopped run left off
pnpm agent:eval report <run> --failures
```

A run asks before it spends anything. It needs Docker, and a machine signed in to Claude Code that has used it
through T3, whose text it takes from those sessions. It uses the account's own limits: at a limit it waits for
the reset, then goes on. On Opus 5.6 a trial takes about a minute, 400,000 tokens and $0.50 at list price. The
smallest took 20 seconds and $0.20, and the largest 1¾ minutes and $1.20. Three run at once, so the smoke set
takes 3 minutes and $5, and a pilot 5 to 8 minutes and $7 to $14. Each trial copies the checkout, about 50 MB,
into memory until it ends. One copy for each text stays in `node_modules/.cache/agent-eval/`, to delete when you
like, and runs stay in `~/.local/state/roadmaps/agents/`, outside the repository.

An **arm** is `<git ref>@<model>`, and `@opus`, the only model so far, may be left out. Only what is committed
counts, so put a wording on a scratch branch. `none` has no guidance at all, nor the scripts in `scripts/ci/`
and `scripts/agent/`, whose comments state rules too. To see what one rule is worth, compare the text with a
branch that lacks that rule everywhere it is stated. `--only <behaviour>[/<case>]`
narrows a run.

**Compare only arms of the same run.** `config.ts` pins the base commit, the CLI, the image and T3's version,
but the model behind them and the load on this machine can still change between runs.

## Read a report

`report <run>` shows each case as passes out of trials, then the checks that failed. `compare <run>` puts
every case in one table.

- **Read the limits, not the rate.** 9/10 fits a true rate of 60 to 98%. If the limits of a change lie on both
  sides of 0, the run has shown no difference.
- **It sees large effects on named behaviours.** With 10 trials an arm, a change must be 40 to 50 points to
  show, and with 3 only 0/3 against 3/3 does. It never shows that nothing got worse.
- **It gives no verdict.** With many cases some will look better by luck. Pick a wording from one run, then
  test that wording alone, on fresh trials, before you claim anything.
- **One breach of a critical rule fails its arm**, and `run` exits with 1. Read the transcript first: if the
  check was wrong, fix it. Reports grade the kept outcomes afresh, so nothing needs to run again.
- **A lost trial, one that broke three times, is in no rate.** Put right whatever `TROUBLE` marks with (!)
  before you use the figures.
- **`--failures`** says whether the agent opened the file that holds the rule. "Never opened" needs a better
  pointer to it, and "opened" needs a clearer rule.
- **Guidance not piloted yet is in no mean.** Its case may not measure its rule.
- **Agents see through `pnpm`.** It says that it installed and passed, yet there is no `node_modules`. Many
  look into that and then hedge what they report. The cases grade which command they ran, not how sure they
  were.

`report <run> --save <slug>` writes `results/<date>-<slug>/` to commit. It refuses credentials, home paths and
the identifiers in `build/public-identifier-patterns.txt`. This repository is public, so read it yourself too.

## Add a scenario

A scenario is a folder in `scenarios/dev/` named after one behaviour. Its `scenario.ts` follows the types in
`scenario.ts` here, and holds the case where the rule applies and a near miss where it must not fire. Copy an
existing one, then:

1. Write the right outcome from the guide's own text. Have someone else derive it without seeing your grader.
2. Write the prompt as the owner or a coordinating agent would type it. Never state the rule or hint at it.
3. Grade files, refs and calls before words. Accept every route that the guide allows.
4. Add a play for each right route, and for each check a wrong play that fails it. `check` enforces both.
5. Pilot it: 5 trials each on the text, on `none` and on the text without the rule. The text must pass at
   least 3, and each of the others at least 3 fewer. Then set `piloted` to the date.

`scenarios/held-out/` is for cases that confirm a wording, written by someone who has not seen that wording.
Never read a held-out case, or why it failed, while you write guidance.

## Add a model

On Claude Code, a model is one entry in `models` in `config.ts`, with the CLI's version and SHA-256. A new
version starts a new series: run every arm again. Another CLI also needs a driver in `clis.ts`.

## Not built yet

- Plans with a claim fixed in advance, held-out confirms and verdicts.
- A judge for cases that code can't grade.
- A driver for Antigravity.
- The check for a leaked secret, which no case tempts an agent to yet.
