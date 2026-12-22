# Changelog

Shown by the installer when an older installation is updated. One section per version, newest first.

## 0.3.0
New component `intelligence`, off unless you add `--with intelligence`. Its scripts are installed in any case and do nothing by themselves.
- `flow.mjs`: one way through all scripts for any piece of work. It says what is known, how much thinking, planning and measuring a task needs, refuses "done" while a part is open, and lets everyday work teach as much as a run. Three sentences in the block of `CLAUDE.md` name it.
- `discover.mjs`: ranks what is worth doing, from dead and doubled code, untested hotspots, repeated failures and stale lessons, and writes the task for an entry. It learns from what you accept and dismiss.
- `discover.mjs look` and `propose`: ideas for the product itself - features, workflows, user experience, innovation - from sides chosen for the project, checked, ranked together with the rest, and never suggested twice. `prompt` and `next --json` write the whole task.
- `hygiene.mjs`, `quality.mjs`, `learn.mjs`: the parts behind it, each usable alone.
- `memory.mjs` and the skill `remember`: facts, experience, decisions and your preferences with reason, proof, certainty and use. They stay in this clone; `share` puts one into `LESSONS.md`. What fits is shown at a session start, in plans, in discovery and with every task.
- `experience.mjs`: learns by itself from tasks, checks, reviews, decisions, answers and reversals, recognises failures that come back, and has the next attempt take another way.
- `evolve.mjs` and the skill `evolve-skills`: turn what came back in several tasks into a candidate for a better skill, instruction or wording, check its form, try it on every other fitting task, and activate or take it back with your yes. `skills.mjs` names fewer skills per task: one that leads, others only for a part it lacks.
- `experiment.mjs`: does the same tasks with and without a change, under checks fixed before, and says improved, equivalent, worse or inconclusive by several measures at once. `loop.mjs` keeps to a scope, knows noise, watches other numbers, and can wait for an outside judgement; `round` now needs `--because`.
- `parallel.mjs --json`; `discover.mjs export` and `import`: the backlog goes along to another clone, an accepted entry has to be accepted there again.
- Records keep less of a secret: the whole private key, Turkish names of a password, a password with an @. `integrity.mjs` sees a coverage limit that sinks beside one that stays, also under the same name in another scope.
- A session starts faster: git is asked once per folder where its shared part is.
- What only you decide (`autopilot start`, `discover accept`, `memory forget-all`, `evolve trial`, `activate`, `rollback`) runs only right after the guard asked about exactly that, or in your own terminal.
- `case.mjs`, `loop.mjs`, `plan.mjs`: records for hard questions, measured improvement and checked plans. They survive compaction.
- `autopilot.mjs`: a development batch that goes from task to task - chooses, hands out, judges, keeps or takes back, looks for more - in the modes `discovery`, `assisted` and `autonomous`. It changes nothing until you set `autonomy.mode`. The guard refuses edits and commands outside the limits while it runs.
- `team.mjs` and `roles.mjs`: decide whether a plan needs agents at all, hand out steps with their own checkout and words, judge the results and join what works together. It weighs less time against more tokens by the plan's `urgency`, risk and what earlier steps cost here. The guard gives every file one owner and keeps agents inside their step. `reason.mjs ask` and `view`: independent proposals before an expensive decision.
- `reason.mjs` and the skill `weigh-options`: choose how much thinking a task deserves, compare ways that differ, prove what they rest on, have the choice criticised in a few rounds, and go on from a failure with another approach. `autopilot` uses it for every task.
- Ideas say what they rest on: `supported`, `original` or `speculative`. Invented demand is refused.
- The guard also sees commands behind `timeout`, `nice`, `npx` and the like, and those of the `Monitor` tool. The records in `.git/ai-kit-learning` are closed to direct edits.
- `verify.mjs` keeps a short history of its runs inside `.git`.
- New settings, all optional: `hygiene`, `memory`, `discovery`, `reasoning`, `team`, `autonomy`, `evolution`, `experiments`.

## 0.2.0
- Hooks judge the checkout the work is in, also after a session entered a worktree. `node .ai-kit/parallel.mjs` shows shared files and merge conflicts between checkouts.
- `node .ai-kit/where.mjs <file path>` prints an outline with line ranges.
- `node .ai-kit/run.mjs <command>` keeps a command's whole output in a file and prints the exit code, the failing lines and the end. `verify.mjs` does the same for a failed check.
- The session start names uncommitted files and other checkouts.
- Updates: refuse a downgrade, undo everything when a step fails, keep a file you changed unless the kit's version changed too, show differences with `--diff`.
- Nothing to change in `config.json`.

## 0.1.0
- First version.
