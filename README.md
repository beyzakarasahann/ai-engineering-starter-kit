# AI Engineering Starter Kit

Adds a working method with enforcement to a repository that is developed with [Claude Code](https://claude.com/claude-code): changes are verified and reviewed on their exact content, dangerous commands are stopped, and the agent loads only the context it needs.

It is a set of plain files: Node built-ins only, no dependencies, no service, no background process.

## Status
Version 0.4.0 is the first release in which all parts work together. How far you can rely on each:

| Part | State |
|---|---|
| Checks, guard hooks, documentation and integrity gates, review tied to the content, installer | on by default; the most used and most tested part |
| `intelligence`: one way of working from task to result, with discovery, reasoning, planning, memory and bounded autonomy | **experimental**, off unless you ask for it. Covered by tests and tried on copies of this kit; not yet used for weeks in a real product |
| `trial`: advice on models and parallel work | **experimental**, off, effect not shown |

Known limits are in [ROADMAP.md](ROADMAP.md#known-limits-of-this-release). There is no licence yet (`UNLICENSED` in `package.json`): you can read it, and further use needs the owner's agreement.

## Requirements
| Tool | Version | For |
|---|---|---|
| Node.js | 20 or newer | everything |
| git | tested with 2.39; finding merge conflicts between worktrees needs 2.38 | everything |
| Claude Code | tested with 2.1.345; older versions are not tested | hooks, agent, skills, path rules |
| GitHub CLI `gh` | signed in | only the merge check |

Developed on macOS; CI runs the tests on Linux. Windows, and git with `core.autocrlf=true`, are not tested: other line endings make an update see changed files. The project you install into can be in any language.

## Quick start
The project has to be a git repository with nothing uncommitted. `<kit>` stands for `git+https://github.com/<owner>/ai-engineering-starter-kit.git`; add `#<tag, branch or commit>` to choose a version. In the project:

1. See what would be written. Nothing is changed:
```bash
npx --yes "<kit>" install . --dry-run
```
2. Install, either the proven part alone:
```bash
npx --yes "<kit>" install .
```
   or with the experimental part:
```bash
npx --yes "<kit>" install . --with intelligence
```
3. Look at `.ai-kit/config.json`. The installer fills in the checks it recognises (npm scripts, pytest, ruff, Go, Cargo); correct the commands and add `risk` patterns for the parts that matter most.
4. Try the checks:
```bash
node .ai-kit/verify.mjs
```
5. See whether everything is in place; what is broken is named with its repair:
```bash
node .ai-kit/kit.mjs
```
6. Commit, and start a new Claude Code session. Hooks and skills load only in a new one.

With a copy of the kit on this machine it is `node bin/ai-kit.mjs install /path/to/project`, with the same options.

## Daily use
Work with Claude Code as before and say what you want in your own words. What happens by itself:

- **While working**, dangerous commands are stopped or you are asked, and code that nobody checked is sent back once.
- **At the end of a batch**, say "finish the batch": all checks, the documents, an independent review, a pull request. You decide about the merge.

With `intelligence`, every larger piece of work takes one way:

```
task → what is known here → how much thinking → plan or measurement, if it needs one → build → check → what it taught → next
```

`node .ai-kit/kit.mjs can` lists what you can ask for here. The most used:

| You want | Say or run |
|---|---|
| to see everything on a page | `/dashboard` |
| something done | say it; the agent begins with `node .ai-kit/flow.mjs begin "<the task>"` |
| to say it short: "go on", "make it faster", two wishes at once | say it; for an unclear one the agent asks the records with `node .ai-kit/intent.mjs "<your words>"` |
| to know what is open and what comes next | `node .ai-kit/flow.mjs` |
| ideas for what to improve | "what should we improve?" |
| a screen designed or improved, and looked at | "improve this page" |
| a larger goal planned, also over weeks | `/plan-work <the goal>` |
| something faster or smaller, with proof | `/optimize <what>` |
| the project improved without you, for some hours | `/improve 3h`: [Let it develop](#let-it-develop) |
| to stop saying the same thing again and again | `node .ai-kit/debt.mjs`, or "what do I keep repeating?" |
| to see or correct what it remembers | `node .ai-kit/memory.mjs list` |
| to know what time and reading were spent on | `node .ai-kit/efficiency.mjs` |
| settings that fit this project better | `node .ai-kit/kit.mjs advise`: proposals with their numbers; you change the configuration, or not |

One agent does the work. More are started only when a plan shows that the time saved is worth the tokens.

## Updating
Each project keeps the installed version, the chosen components and a hash of every kit file in `.ai-kit/manifest.json`. From a current copy of the kit:
```bash
node bin/ai-kit.mjs status /path/to/project
```
```bash
node bin/ai-kit.mjs update /path/to/project --dry-run
```
```bash
node bin/ai-kit.mjs update /path/to/project
```
Or in the project, without a copy of the kit: `npx --yes "<kit>" status .`, then `update . --dry-run`, then `update .`

- It prints the notes of [CHANGELOG.md](CHANGELOG.md) since the installed version, and components that are new. New components are never switched on by themselves.
- `config.json` and `PROGRESS.md` stay. A configuration the new version cannot read is a conflict.
- A kit file you changed stays yours. It is a conflict only when the kit's version of it changed too; `--diff` shows the difference.
- An older kit does not replace a newer one without `--allow-downgrade`.
- When a step fails, everything written so far is put back.
- `rollback` instead of `update` takes the last install or update of this clone back, file by file, and does nothing if one of them was changed since. In another clone revert the commit.
- A setting that got another name moves with its value; the rest of the configuration is not touched.
- Keep `manifest.json` in git. If it is lost, `install` takes over `.ai-kit/` again, but a later removal leaves the kit's agent, skills and rule, because they could be yours.
- Afterwards run `node .ai-kit/verify.mjs`, commit, and start a new session. Updated gates count as high risk, so the project's own review applies.

## What you get
| Capability | Where |
|---|---|
| Independent auditor: read-only, other context, verdict tied to the exact content | `.claude/agents/auditor.md`, `SubagentStop` hook |
| Documentation maintenance: new false statements and unexplained changes fail; the agent corrects them, the script never edits | `.ai-kit/docs.mjs` |
| Progressive disclosure: short `CLAUDE.md`, procedures in skills, size limit checked | `finish-batch` skill, `docs.mjs` |
| Context forking: a question that needs many files returns only its conclusion | `investigate` skill |
| Path-scoped rules: load with their files; a rule that can never load is an error | `.claude/rules/`, `docs.mjs` |
| Just-in-time retrieval: file and line, or an outline, instead of the file | `.ai-kit/where.mjs` |
| Dynamic context injection: current state when a session starts or a skill loads | `SessionStart` hook, `finish-batch` |
| Deterministic hooks: refuse, ask, send back, file the verdict | `.ai-kit/hooks/` |
| Session continuity: notes of this branch, also after compaction | `PROGRESS.md`, `session.mjs` |
| Worktrees: hooks judge the checkout the work is in; shared files and merge conflicts are seen before a merge | `.ai-kit/parallel.mjs`, `.ai-kit/hooks/` |
| Output filter: the whole output in a file; the exit code, the failing lines and the end on screen | `.ai-kit/run.mjs`, `verify.mjs` |
| Batch workflow: quick checks between steps, full checks and one review at the end | `.ai-kit/verify.mjs` |

How each part is enforced, every setting and the limits: [template/.ai-kit/README.md](template/.ai-kit/README.md), which is installed with the kit. What comes next: [ROADMAP.md](ROADMAP.md).

## Choosing components
`--without a,b` leaves parts out, `--with a,b` adds optional ones.

| Component | Default |
|---|---|
| `guard`, `session`, `auditor`, `skills`, `rules`, `claude-md`, `progress` | on |
| `dashboard`: the skill `/dashboard` and its page | on |
| `ci`: GitHub workflow for the integrity and documentation gates | off |
| `git-hooks`: pre-commit and pre-push for this clone | off |
| `worktree-links`: new worktrees share the folders in `proofLinks`, such as `node_modules` | off |
| `intelligence`: one way from task to result, with discovery, reasoning, plans, improvement loops, memory, agents where they help and bounded autonomous work; experimental, see [ROADMAP.md](ROADMAP.md) | off |
| `trial`: model choice, `parallel-work` skill, instructions for the compaction summary; not proven yet, see [ROADMAP.md](ROADMAP.md) | off |

The other scripts in `.ai-kit/` are always installed. `auditor` needs `session`, which files its verdict.

## Existing configuration
- `.claude/settings.json`: the kit adds its hooks next to yours and, with `worktree-links`, the list of shared folders if you have none. It changes nothing else. The file is written again as indented JSON.
- `CLAUDE.md`: the kit adds one marked block at the end.
- Any other file that is in the way is a conflict. Then **nothing** is written, and the exit code is 1. Compare it with `--diff`, leave the component out, or use `--skip-conflicts` to keep yours and install the rest. A file kept this way is a conflict again only when the kit's version changes.
- `.ai-kit/config.json` and `PROGRESS.md` are written once and never replaced.

## Removing it
```bash
node bin/ai-kit.mjs uninstall /path/to/project --dry-run
```
```bash
node bin/ai-kit.mjs uninstall /path/to/project
```
This removes the kit's files, hooks, marked block and receipts. Files you changed, such as your `config.json`, stay and are listed. What was learned and planned stays in `.git/ai-kit-learning`, so that a new installation finds it; `--records` removes it for good. Close running Claude Code sessions in that project first.

## What it costs
Measured in an empty project with version 0.4.0 and the phases after it, in characters; four are about one token.

| | Without options | With `intelligence` |
|---|---|---|
| Block in `CLAUDE.md`, read in every session | 1,700 | 2,200 |
| Descriptions of skills and agents, in every session | 950 | 4,300 |
| One look of the guard at a command | under 0.1 s | the same |
| Files | 0.9 MB | the same |

A skill costs its length only when it is opened. What a task costs beyond that depends on it: a review is one agent, a decision of level *expert* can take several, an experiment ten or more. `node .ai-kit/efficiency.mjs sessions` counts what your sessions really read and waited for.

## When something does not work
Begin with `node .ai-kit/kit.mjs`.

| What you see | Usually |
|---|---|
| Nothing is stopped, no summary at the start | the session is older than the installation, or the folder was not trusted; start a new one |
| "nothing can count as verified" | no `checks` in `.ai-kit/config.json`, or none whose `when` fits the changed files |
| Every script stops with "unknown setting" | a spelling mistake; `kit.mjs` names the setting that was meant |
| "does not exist here" for `base` | fetch the branch, or name the right one in `base` |
| An update stops with a conflict | you and the kit changed the same file; `--diff` shows it, `--skip-conflicts` keeps yours |
| The merge check refuses although the checks passed | they passed on other content; run them again after the last change |
| A page cannot be looked at | no Chrome or Chromium was found: `interface.browser` |

## Intelligence
With `--with intelligence` the agent also gets these. The scripts do the counting, remembering and refusing; the judgement stays with the model, and the skills say how.

| Capability | Skill | Script | What the script refuses |
|---|---|---|---|
| Take any piece of work through all of the below, and only what it needs of them; learn from its outcome | all, by a line in `CLAUDE.md` | `flow.mjs` | "done" while a decision, plan, measurement or agent begun for it is open, or nothing was checked; a measured change without a gain |
| Find what is worth building, improving or removing, keep it in a ranked backlog, and write the task | `improve-codebase` | `discover.mjs`, with `perspectives.mjs`, `backlog.mjs`, `hygiene.mjs` and `quality.mjs` | an idea without a true quote from the project, one that exists already, and one that was rejected or done |
| Answer a hard question, alone or with independent advisers | `hard-question`, agent `advisor` | `case.mjs` | a conclusion without a tested rival or with a source that does not exist |
| Think as much as a task deserves: compare ways, prove assumptions, criticise, decide | `weigh-options`, and every task of `autopilot` | `reason.mjs` | an assumption called verified without proof; a serious objection without a source; the approach that just failed; more rounds that repeat themselves |
| Improve what people see, by looking at the running page before and after | `design-interface` | `interface.mjs` | work on the interface as "done" before somebody looked at this content; a new serious fault as an improvement; a judgement by whoever made it |
| Know what to read for a task, and what was found out before | all | `context.mjs` | an answer whose sources have changed; more than the budget; private files |
| Save time without losing proof, and see where it goes | all | `verify.mjs`, `efficiency.mjs` | a passed check as evidence for content that differs in any file; a failure taken over; a proposal to leave a check out |
| Ask how good the evidence itself is | all | `evaluate.mjs` | to call something measured that is only believed; evidence that belongs to other content |
| Improve something in measured rounds | `optimize` | `loop.mjs` | a round that weakened a check, changed the measure or left its scope; a gain within the noise; more rounds when nothing improves |
| Plan and follow a larger goal | `plan-work` | `plan.mjs` | a step without a check; "done" while the check fails |
| Follow one objective over many branches and sessions | `plan-work` | `roadmap.mjs` | a goal without proof; to go on when the budget is used up, after failures in a row, or on an assumption that is not true; weaker proof of the goal, more budget, or to end it, without your yes |
| Decide whether agents help, share a plan out, join what fits | `plan-work` | `team.mjs`, `roles.mjs` | agents that save too little; two owners of one file; an agent that starts agents or leaves its step; a result whose check fails, alone or with the rest; the same attempt twice |
| Remember: facts of the project, what worked and failed, decisions, your preferences | `remember` | `memory.mjs` | a record without a reason; a fact without proof; keys, mail addresses, long numbers; what would permit something; what contradicts a better proof |
| Find what you have to say again and again, why, and whether it gets less | `remember` | `debt.mjs`, with `prompts.mjs` | to keep a wish without your yes to the sentence and its place; to loosen a check, question or limit because it was asked for often; to claim fewer repetitions from too few days |
| Carry experience to another project, or take it in; off until you turn it on | `remember` | `exchange.mjs` | names, places, code, addresses and personal data; to leave or arrive without your yes; what needs something not used here, is old, or contradicts better proof |
| Learn from tasks, checks, reviews, decisions and your answers, without being asked | all | `experience.mjs`, `learn.mjs` | to call one failure a pattern; to learn the same event twice |
| Improve the way of working itself: find what costs effort, try a change, keep or take it back | `evolve-skills` | `evolve.mjs` | to try anything by itself that you have not allowed in merged settings; what was turned down before in other words; a fourth attempt after three without a gain; a pattern from fewer than three tasks; a text that permits, loosens or runs something; to activate what was not tried, did worse, or has not your yes |
| Find out whether another way of working is better | `evolve-skills` | `experiment.mjs`, `compare.mjs` | tasks or checks changed after the start; a verdict from too few tasks; better numbers paid with wrong results; an experiment inside a run |
| Develop by itself for one batch: choose, build, judge, keep or take back, go on | `autopilot`, started only by you | `autopilot.mjs`, with `limits.mjs` | everything outside the limits in `autonomy`; work without proof; a push |

Run history, plans, decisions, cases and what was learned are inside `.git`, on this machine only. Nothing of it reaches another project or a commit unless you say so.

### What it remembers
`node .ai-kit/memory.mjs list` shows every record with its reason and how sure it is. `correct`, `retire` and `drop` change or remove one, `forget-all` all of them, `export` prints them for another clone, and `share` puts one into the committed `LESSONS.md`. Say in your own words what you want, for example "this is too complicated for us": the skill `remember` keeps it, where it holds. A record informs; it never opens a limit, a gate or a permission.

### See it: `/dashboard`
Type `/dashboard` in Claude Code, in any project with the kit, or `node .ai-kit/dashboard.mjs open` in a terminal. A page opens in your browser for the project you are in, in English or Turkish:

- **Home**: write what should get better, choose how long, say how far it may go, press Start. While it works: what it does now, how much time is left, what is finished; Pause and Stop.
- **Discoveries**: what is worth improving, why, how sure that is, and what became of it. Say no or "not now" on the page; for a yes you copy one line.
- **Work history**: what changed in the product, with pictures from before and after where there are some.
- **Learning**: what it keeps in mind, and how it changed its own way of working.
- **Settings**: what it may do and what it never does. Everything technical is one step further, under "Advanced".

One small server on your computer serves all projects; choose the project at the top. The page shows only what is recorded. Your yes stays in Claude Code: to start work, the page writes the sentence and you paste it. How it is protected and what it cannot do: [the README in your project](template/.ai-kit/README.md#a-page-that-shows-it).

### Let it develop
Type this in Claude Code:
```
/improve 3h
```
Or say what matters: `/improve the checkout, 2h`. It looks for what is worth doing, builds it, checks it, keeps what works and takes back what does not, and goes on until the time is over or nothing is worth it. The first time it asks one thing: may it build, or only suggest? Before each session you confirm the limits once. At the end you get a report in plain words; nothing is pushed.

To set the limits yourself, in `.ai-kit/config.json`:
```json
"autonomy": { "mode": "autonomous", "scope": ["src/**", "tests/**"], "protect": ["src/billing/**"], "kinds": ["*"] }
```

`node .ai-kit/autopilot.mjs halt` in any terminal stops it. Modes, limits and what goes on by itself: [template/.ai-kit/README.md](template/.ai-kit/README.md).

## What enforces what
| Capability | Claude Code itself | Enforced by a script or hook | Only an instruction |
|---|---|---|---|
| Model routing | an agent call can name a model; the auditor's is fixed in its file | - | which model for which work (`trial`) |
| Several agents | starts them; tells the hooks which call comes from an agent | one owner per file, who may start an agent and how many, the model named for a step, what is joined (`intelligence`) | following `team.mjs next`; the efforts and files written into the plan |
| Choosing and combining skills | loads a skill when its description fits; runs `investigate` in a separate context | unreviewed or unverified work is sent back and not merged, whichever skill was used | the order of skills, and when `investigate` is worth it |
| How much thinking a task gets | - | the level, and that a run hands in its decision before `done` | the quality of the options and the criticism |
| Learning | its own memory folder, beside this one | taking records out of the history, showing those that fit, refusing an approach that failed here, the order of work | noticing that you corrected something; judging whether a lesson is right; using it |
| Output filtering | shortens very long output | `verify.mjs` for a failed check; `run.mjs` when it is used | using `run.mjs` for long commands |
| Compaction | writes the summary | branch state and notes return afterwards | what the summary must keep (`trial`) |
| Worktrees | creates them; shares folders with `worktree-links` | hooks judge the right checkout; `parallel.mjs` finds conflicts when it is run; `team.mjs` makes and removes the ones of a plan | splitting work without a plan (`trial`) |

## Developing the kit
`template/` is what gets installed; `bin/ai-kit.mjs` installs it. `npm test` installs the kit into throwaway repositories and makes the gates refuse what they exist to refuse. For a release, raise `version` in `package.json` and add a section to `CHANGELOG.md`: that is what a project sees when it updates.
