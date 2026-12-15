# AI kit in this repository

Installed by the AI Engineering Starter Kit. `config.json` is yours. The other files in this folder come from the kit: an update replaces them, except those you changed.

| Step | Enforced by |
|---|---|
| Run the checks a change needs | `node .ai-kit/verify.mjs`: picks checks from the diff and files a receipt for exactly this content; the `Stop` hook returns unverified work once |
| Quick checks inside a batch | `node .ai-kit/verify.mjs --quick`: never counts as verified |
| Regression proof | `verify.mjs` runs the changed tests on the old code; on a `fix/` branch, tests that also pass without the fix fail the run |
| Documentation | `node .ai-kit/docs.mjs`: fails on new false statements, and on a documented change without an update or a `Docs-impact: none - <why>` line |
| Weakened checks and secrets | `node .ai-kit/integrity.mjs`: secrets always fail; weakened tests fail in CI without a `Gate-change: <why>` line |
| Independent review | `auditor` agent, read-only; the `SubagentStop` hook files its verdict for the fingerprint it names |
| Merge | `guard.mjs` lets `gh pr merge <number>` through only with green checks and an approval of exactly this content |
| Context | start summary from git and the progress file; `node .ai-kit/where.mjs <term or file path>`; the `investigate` skill reads in a separate context; rules load with their `paths:` |
| Long output | `node .ai-kit/run.mjs <command>` keeps everything in a file only you can read and prints the exit code, the failing lines and the end. The guard judges the command behind it. `verify.mjs` does the same for a failed check |
| Worktrees | hooks judge the checkout named in their input; a verdict counts while some checkout holds exactly the reviewed content; `node .ai-kit/parallel.mjs [paths]` shows shared files and merge conflicts |

**Fingerprint**: a hash of every changed code file against `base`. Committing does not change it; editing one line does, and that voids the checks and the review. Receipts are inside `.git`, on this machine only.

## config.json
A list here replaces the default list. An unknown name or a wrong type is an error. Patterns are globs (`**`, `*`, `?`, `{a,b}`) from the top folder.

| Setting | Meaning | Default |
|---|---|---|
| `base` | what changes are compared with | `origin/main` |
| `progressFile` | notes shown at session start | `PROGRESS.md` |
| `checks` | `{name, run, when, cwd, env, quick, minRisk}`: run `run` when a changed file matches `when`. `quick`: also between steps. `minRisk`: `"medium"` or `"high"`, for slow checks | detected at installation |
| `changedTests` | `{match, run, cwd}`: command for changed tests, with `{files}` | detected at installation |
| `proofLinks` | folders linked into the temporary checkout of the regression proof, and into new worktrees with the component `worktree-links` | `node_modules` |
| `code.ignore`, `code.always` | files that cannot change behaviour; exceptions to that | documents and images; `requirements*.txt` |
| `tests` | more test file patterns | usual names are known |
| `risk.high`, `risk.medium` | patterns for the risk level | migrations, Docker; none |
| `risk.access` | who may see or do what: high risk, and the owner confirms the merge | none |
| `risk.gate` | more files that change what "passed" means | CI, `.ai-kit`, `.claude`, `CLAUDE.md` are always included |
| `risk.smallChangeLines` | more changed lines than this is medium risk | 80 |
| `audit.required` | medium and high risk need the auditor | `true` |
| `privatePaths` | never committed, never opened by the lookup agent, asked about before an edit. `.env`, keys and SQLite files always count | none |
| `guard.deny`, `guard.ask` | `{pattern, reason}`: regular expression on the whole command | none |
| `guard.mainBranches` | branches that change only through a pull request | `main`, `master` |
| `guard.lookupAgent` | agent type limited to looking things up; `null` turns that off | `Explore` |
| `guard.requireCi` | a pull request without any CI check cannot be merged | `true` |
| `guard.migrations`, `guard.safeToDelete` | files searched for dropped tables or columns before a merge; folders that may be deleted without asking | migration folders; build folders |
| `docs.records` | documents that describe one moment and are not checked | changelog, `.github`, the folder `archive` in `docs` |
| `docs.impact` | `{when, update, what}`: a change in `when` needs one of the documents in `update` | none |
| `docs.settings` | `{pattern, code, documentedIn}`: settings the code reads must be documented, and the reverse | off |
| `docs.changelog` | file that needs a line for a `feat` change | off |
| `docs.alwaysLoadedLimit` | characters allowed in `CLAUDE.md` | 4500 |
| `where.text`, `where.locale` | JSON translation files; language for lower case | none; `en` |
| `hygiene.ignore`, `hygiene.largeFile` | files the scan leaves out; lines from which a file is reported as large | none; 800 |
| `memory.file`, `memory.days` | where lessons are kept; days after which one has to be confirmed again | `LESSONS.md`; 180 |
| `discovery.goals` | what you want from the product, in sentences; entries can name the one they serve | none |
| `discovery.perspectives`, `discovery.always`, `discovery.never` | how many sides one look takes; sides that always or never take part: `product`, `experience`, `innovation`, `architecture`, `performance`, `reliability`, `simplification` | 3; none; none |
| `discovery.weights` | what counts how much in the ranking: `value`, `impact`, `technical`, `innovation` | 0.35, 0.3, 0.2, 0.15 |
| `discovery.web` | the agent may look at other products on the internet. An instruction, not a lock | `false` |
| `autonomy.mode` | the most a run of `autopilot` may do: `discovery`, `assisted`, `autonomous` | `discovery` |
| `autonomy.scope`, `autonomy.protect` | patterns a run may change; patterns it never changes | everything; none |
| `autonomy.kinds` | permitted kinds, as `discover.mjs` prints them, or `"*"`. Add `new feature`, `missing functionality`, `innovation`, `automation` or `architecture` to allow them without a yes for each | repairs, user experience, performance, simplification |
| `autonomy.maxRisk`, `autonomy.maxEffort`, `autonomy.minScore` | `low` or `medium`; larger work (1 to 5) and less valuable entries are left to you | `low`; 3; 8 |
| `autonomy.maxTasks`, `maxMinutes`, `maxLines`, `maxAttempts`, `maxFailures`, `maxLooks` | kept tasks, time, changed lines without tests, tries per task, failed tasks in a row, looks without a result | 5, 90, 400, 2, 3, 2 |

## Learning and planning
Each script explains its commands in its first lines.

| Script | Use |
|---|---|
| `discover.mjs` | `look`: what the project is and from which sides to look at it; `propose`: checks ideas and adds them; ranked list; `prompt <id>` and `next` write the task; `accept`, `done`, `dismiss`; `backlog`. `perspectives.mjs` and `backlog.mjs` are its parts |
| `hygiene.mjs`, `quality.mjs`, `learn.mjs` | dead and doubled code; hotspots and how the checks do; failures that repeat |
| `memory.mjs` | lessons: `find`, `add`, `confirm`, `drop`, `check` |
| `case.mjs`, `loop.mjs`, `plan.mjs` | hard question, measured improvement, checked plan |
| `autopilot.mjs`, `limits.mjs` | the development cycle within `autonomy`; `status`, and `halt` from any terminal |

They keep their records in `.git/ai-kit-learning`, shared by all worktrees of this clone. Check commands written into a plan or loop pass the command guard first.

### How an opportunity gets on the list
Scripts find what can be counted. An agent finds the rest, with the skill `improve-codebase`, and hands it in. `propose` refuses an entry that
- quotes nothing from this project, or quotes what is not there;
- says something is missing that the code has, or adds something without naming a smaller way;
- repeats an entry that is open, done or rejected, also in other words;
- has no acceptance criterion that a command or a person can check.

The rank grows with the square of the gain and falls gently with effort, so a large improvement beats several trifles. Proof is counted by the script. An equal gain ranks higher when it comes from less code. An entry whose proof is no longer true leaves the list by itself.

Programs read `node .ai-kit/discover.mjs next --json`: a list of tasks with `version`, `id`, `risk`, `needsOwner`, `acceptance` (`check` is a command), `constraints`, `verification` and the finished `prompt`. `needsOwner` is true for high risk and for everything that adds a function, until the entry is accepted. Reading a task changes nothing; `done` and `dismiss` report the result back.

### A development batch
`/autopilot 3 tasks, only accessibility` starts one. You confirm the start once; the question shows the limits. Then, until a limit is reached or nothing is worth it:

choose → hand out → build → `done` judges → keep, revise or take back → record → next, or look for new opportunities

| Mode | Does |
|---|---|
| `discovery` | looks, ranks and writes tasks; every edit in the project is refused |
| `assisted` | builds only entries you accepted before the start |
| `autonomous` | builds what is inside scope, kinds, risk and size |

- **Kept** only when the work is committed with `Task: <id>`, stays inside the limits, changes no dependency, weakens no check, meets its criteria and passes `verify.mjs`. A criterion whose command passed before the work began proves nothing and needs a statement; statements are listed in the report as not proven.
- **Taken back** by a reversing commit, only the commits of that task. Uncommitted work is kept under `refs/ai-kit/tried/<id>` first. Changes of other people stay.
- **The next choice** uses the run so far: no entry twice, less where something just failed, another perspective after each kept task, more for the goal. Failed approaches are shown to whoever tries the same place later.
- **Closed in every mode**: gates, `.ai-kit/`, `.claude/`, `CLAUDE.md`, private files; pushing, GitHub, publishing, dependencies. In the mode `autonomous` also everything of high risk. A command the guard would ask about is refused during a run, and the task is blocked.

| Goes on by itself | Because of |
|---|---|
| from task to task, in one turn | every answer of the script contains the next task: an instruction the agent follows |
| when the agent ends its turn too early | the `Stop` hook, while the state of the run still changes |
| after a compaction | the `SessionStart` hook names the open run |
| after the session was closed | nothing. Open a session and type `/autopilot`; state and time limit are still there. The clock runs on meanwhile |

State is in `.git/ai-kit-learning`: `autopilot.json` (the run), `autopilot-last.json` (the last report), `attempts.jsonl` (what was tried and how it ended).

## Limits
- `propose` compares words. It recognises "Cancel an order" in "Let customers cancel orders", and not in "Take back a purchase". It proves that a quote exists, not that the conclusion is right, and the ratings are the agent's.
- The places `look` names come from patterns for common languages and frameworks; an unusual project gets fewer of them.
- The backlog is in this clone only. A new clone knows no earlier answers.
- `hygiene.mjs` compares names. Code that is found only at run time looks unused; a finding is a question, not an order to delete.
- `quality.mjs` reads commit subjects: without words like "fix" it sees no repairs.
- A run limits the session that works on it. The guard sees edits and commands; a file written by a script is found only when `done` looks at the commits. Time is checked between steps. Tokens and cost are not measured; use the limits of Claude Code for them.
- The guard reads commands; it is not a sandbox. A script that hides what it does can get past it, and it sees neither connected MCP tools nor merges in a browser. Protect the main branch on the server as well.
- A push without a branch name is judged by the checkout it runs in. Where that is not certain (subshells, several `cd`, `--git-dir`), every possible one counts, so a push from a feature branch can be refused: run it alone, or as `git -C <folder> push`.
- The limits of `guard.lookupAgent` hold for every use of that agent in this repository, not only for the `investigate` skill.
- `gh` runs inside the hook with the environment of Claude Code. A special setup, such as `GH_CONFIG_DIR`, goes under `env` in your personal Claude Code settings.
- The documentation check knows names: paths, links, npm scripts, settings. Whether a sentence is right is the auditor's work.
- Two sessions in one folder share the state of the checks. A worktree separates files, not permissions, ports or a development database.
- `run.mjs` finds failing lines by usual words such as "error" or "not ok". A failure in other words is only in the file it names. It starts no shell, and a permission rule for `npm test` does not cover `node .ai-kit/run.mjs npm test`. The files are in the system's temporary folder; the next run deletes those older than a day.
- `parallel.mjs` sees tracked files only: a new file that was never added is not compared.

## Turning it off
One part: install again with `--without <component>`. Everything: `uninstall` from the starter kit. By hand: delete the entries that start a script in `.ai-kit/hooks/` from `.claude/settings.json`, and every hook stops.
