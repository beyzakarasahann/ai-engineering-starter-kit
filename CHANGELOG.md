# Changelog

Shown by the installer when an older installation is updated. One section per version, newest first.

## 0.5.0
In development.
- `/dashboard` has a page **Solved**: finished tasks and repairs with what shows that they work, and "no proof" where nothing does. A discovery has a button **Solve**: it opens the Claude app in the project with the task typed in, and Enter begins it. Nothing has to be copied any more where the app is installed. "yayımla" is understood like "yayınla".
- **Faults are proved, and so is their end.** A bug gets on the list only when a command showed it twice or a picture shows it; a quoted line is a suspicion. It is done only when the same command no longer shows it, or a new picture was taken. Before and after are kept and shown on the page; what was only said is called that. An export with something seen on a screen can be imported again.
- `intent.mjs`: what a short sentence is about, in English and Turkish: its wishes, the work "it" can mean, the way that fits, whether a question is needed, and what was not allowed. The first page of `/dashboard` asks for one sentence and shows what it is taken for; time, place and freedom of a longer run are one step further.
- **`/improve 3h`** is the one way to let it work: say how long, and what matters if you like. It takes the place of `/autopilot`, which the update removes; settings, records and `autopilot.mjs` keep their names. The first time it asks whether it may build or only suggest.
- **Was it worth it?** Two weeks after an improvement was finished the next look asks what came of it. The answer needs what was seen in use, a "no" also what was misjudged; it moves the order of later proposals, and the next look is shown what earlier choices got wrong. Being finished never counts as success. `discover.mjs worth`. The dashboard says of every finished improvement what else was possible, what was expected, what came of it and what the next choice takes from it.
- The list of findings no longer holds "repaired again and again" and "hidden dependency": true, and of no use to anybody. A look starts at these places instead.
- `debt.mjs` finds **prompt debt**: what you have to say again and again, in English and Turkish, with the cause the records show. Nothing is kept without your yes to the exact sentence, its place and its end; what asks for fewer checks or questions is never proposed. It counts whether a wish is said less often afterwards, and says so only with enough days. Reads the session records of this machine and stores no text of them (`prompting.read`). On the page under Learning, in detail under Advanced.
- Wishes that hold for everything are shown at every session start; a wish can have an end (`until`) and a place (`debt.mjs scope`).
- The README says in a minute what this is; the rest moved to `docs/guide.md`. `docs/compared.md` tells it apart from similar tools and what is shown from what is only built. `self/` holds the first run of the kit on its own source.
- What the kit found in itself, and two independent readers after it: a "no" can no longer be undone by putting the entry off or by importing a file; `start --only <ids>` builds these and no other; "two and a half hours", `1h30` and "iki buçuk saat" are understood, a time the sentence only speaks of is not, and two durations are refused; "work by yourself" is no longer taken for work on itself; "merge the two lists" and "push notifications" name no permission; wishes such as "never ask me" are refused in more wordings, and a password typed as a sentence is recognised in the usual wordings and not shown; long commands count as working time; the time estimate learns from the first task; a file of search patterns is no longer taken for a server or a database; the page has a key of its own, which cannot add projects; one damaged record no longer hides the list.
- `research.mjs`: the way of working studies itself. It says what each ability has shown by the records, holds estimates against what came, turns a weakness into a question with explanations that compete, and compares versions by a measure that was fixed before, on cases that were held back. It is no sandbox: a version runs with your rights.
- The documentation check no longer calls the kit's own unchanged files and block repeated text, nor the name of a branch a missing file; both kept the kit from working on itself. Who copies from them is still told.
- `/dashboard` has colours that mean something: every page has its own, on its tab, its band and the door on Home that leads to it, by day and by night. On these doors stands one mark for each thing found, finished or learned.
- `/dashboard` asks **"Shall we add this?"** about new features: at most three at a time, only what rests on the project, is no bet and is worth its work. "Add it" writes the sentence with your yes for Claude Code; "No" and "Not now" are remembered. Weaker ideas stay in the list, unasked.
- `/dashboard`: **Do all** under Discoveries writes one sentence that says yes to every open discovery and has them built one after another, with a time that should be enough. As before, the yes itself is given in Claude Code.
- `/dashboard`: a local page for the project you are in, in English and Turkish, made for somebody who knows nothing about how the kit works: Home, Discoveries, Work history, Learning, Settings, and every detail under "Advanced". One server for all projects, only on this computer. It can pause and stop a session, turn a discovery down or put it off, and writes the sentence for everything that needs a yes. New component `dashboard`, part of a new installation; an existing one adds it with `update --with dashboard`.
- `discover.mjs defer <id> --why "..." [--until day]` puts an entry off, `prefer <id> high|normal|low` puts it first or last; `high` asks you. An entry says where it was found and since when.
- Ideas are judged harder: an addition or a day of work has to say what happens without it, what will show that it was worth it and what must not happen; by its own ratings it has to beat doing nothing, and what fits every product needs two places or an aim. Dropped ideas are remembered. What was understood about the product is asked once and kept with its lines. A task text names the product, the negative cases and the success; `--missing` says what it lacked, `--useful` whether it was worth it, and `evolve.mjs ways` counts both. Fitting ways of thinking are named for larger decisions only. An older backlog stays valid.
- A run by its duration, such as `/improve 5h`: One yes covers it, tasks and lines grow with the time, nothing is begun that does not fit into the rest, pauses and a sleeping computer do not use it up, what needs you is put aside, and the report says how long was really worked, what waits for you and what the next run could be about. New: `pause`, `resume`, `autonomy.maxSessionMinutes`.
- `evolve.mjs` finds weaknesses of the way of working by itself: every closed task is looked back on, and what separate tasks have in common becomes an entry of one list (`backlog`). What you name in `evolution.allow` - how much a task is given to read, lessons that do not help - is tried, kept and taken back by the numbers; nothing is allowed by default. `engine` says whether improving pays; after three attempts without a gain it rests.
- The depth of thinking follows from how earlier tasks of the same kind went.
- Repaired: `experiments.priorities` could not be set at all, and `kit.mjs advise` looked for its records under names that do not exist, so it never had advice.
- `evaluate.mjs`: what got better, how that was measured, how reliable the measurement is and what nobody knows. `probe` puts deliberate mistakes into the changed lines and names those the checks miss; `trust` counts false alarms and misses of a check; `criteria`, `hold` and `trend` look at criteria, earlier gains and the last tasks.
- `kit.mjs`: what is broken in this installation and how to repair it, what you can ask for, and settings the records speak for. The installer has `rollback` for the last install or update and `uninstall --records`; it says what it recognised, and moves renamed settings along.
- `evolve.mjs`: the measure of a trial is fixed when it begins, harm in one kind of work stops an activation, changes that meet the same tasks come one after the other, and after three failed changes the owner is asked for an idea. New: `ways` and `history`.
- `exchange.mjs`: lessons for other projects, off by default. Only marked ones leave, in words that name nothing of this project, after your yes; what arrives is a guess with its origin and can be taken back as a whole. It replaces `memory.mjs export --general`, which looked for nothing.
- `roadmap.mjs`: one objective over several branches and sessions, with milestones, assumptions, a budget and stop conditions. `flow.mjs begin --for 1.2` joins a task to it; `plan-work` says when.
- `verify.mjs` does not repeat a check that has just passed on identical content (`verify.reuseMinutes`; `--fresh` repeats it) and can run checks side by side (`verify.parallel`). A check that depends on something outside of the folder needs `"reuse": false`.
- `efficiency.mjs`: where time and reading go, from the checks, the tasks and the sessions of this folder, and what was begun and left.
- `context.mjs`: a reading list for a task within a budget, answers that are kept as long as the lines they rest on stay the same, a map, and a measurement of the list on past commits. `flow.mjs begin` and `where.mjs` use it.
- `interface.mjs` and the skill `design-interface`: the running page is measured and photographed before and after a change, compared, and judged by a reader who does not know which picture is new. Work on the interface is not finished before somebody looked at it. Uses a browser that is installed already.
- `discover.mjs`: ideas may rest on what was seen in the page; pages that no other file leads to are named.
- Verdicts that were too sure, found by an independent review: three tasks against many are no longer "improved", a repeated task counts once, tasks without a result make a comparison inconclusive, committed lines are counted, and the command and files of a check are sealed.
- A serious objection against something hard to undo is not shaken off by handing in the same draft again; the owner's words go into `"owner"`.
- `loop.mjs`: a measure behind `npm run` or `make` is protected too, `--watch` needs its first number, a second reader adds to the first.
- `memory.mjs`: the newer word of the owner replaces the older one, an agent's report does not stretch it, and `--stops` is searched for personal data.

## 0.4.0
The first release in which all parts work as one: everyday work and autonomous runs take the same way from a task to a checked result, and both are learned from. The new parts belong to the component `intelligence`, which stays off unless you chose it.
- `flow.mjs`: one way through all scripts for any piece of work. `begin` says what is known and how much thinking, planning and measuring a task needs, mostly none; `done` refuses while a part is open or nothing was checked. Without a command it names what is open and the one next step. A short block in `CLAUDE.md` points to it.
- `team.mjs` and `roles.mjs`: decide whether a plan needs agents at all, weighing less time against more tokens by urgency, risk and what earlier steps cost here. One agent is the normal case. Steps that are handed out get their own checkout; results are judged, tested together and only then joined. The guard gives every file one owner and keeps agents inside their step.
- `reason.mjs ask` and `view`: independent proposals before an expensive decision, for quality and not for speed.
- `experiment.mjs enter` asks for every cost when ways of working are compared: coordination, integration, verification, and what a person had to do.
- `discover.mjs export` and `import` take the backlog to another clone; an accepted entry has to be accepted there again. `parallel.mjs --json`.
- Stricter: a coverage limit that sinks is seen beside one that stays, also under the same name in another scope; more kinds of skipped tests are recognised. A pull request that passed before can fail for these.
- Records keep less of a secret: whole private keys, also ones that were cut off, Turkish names of a password, passwords with an @.
- A session starts faster.
- After the update: nothing has to change in `config.json`. New settings, all optional: `team`.

## 0.3.0
New component `intelligence`, off unless you add `--with intelligence`. Its scripts are installed in any case and do nothing by themselves.
- `discover.mjs`: ranks what is worth doing, from dead and doubled code, untested hotspots, repeated failures and stale lessons, and writes the task for an entry. It learns from what you accept and dismiss.
- `discover.mjs look` and `propose`: ideas for the product itself - features, workflows, user experience, innovation - from sides chosen for the project, checked, ranked together with the rest, and never suggested twice. `prompt` and `next --json` write the whole task.
- `hygiene.mjs`, `quality.mjs`, `learn.mjs`: the parts behind it, each usable alone.
- `memory.mjs` and the skill `remember`: facts, experience, decisions and your preferences with reason, proof, certainty and use. They stay in this clone; `share` puts one into `LESSONS.md`. What fits is shown at a session start, in plans, in discovery and with every task.
- `experience.mjs`: learns by itself from tasks, checks, reviews, decisions, answers and reversals, recognises failures that come back, and has the next attempt take another way.
- `evolve.mjs` and the skill `evolve-skills`: turn what came back in several tasks into a candidate for a better skill, instruction or wording, check its form, try it on every other fitting task, and activate or take it back with your yes. `skills.mjs` names fewer skills per task: one that leads, others only for a part it lacks.
- `experiment.mjs`: does the same tasks with and without a change, under checks fixed before, and says improved, equivalent, worse or inconclusive by several measures at once. `loop.mjs` keeps to a scope, knows noise, watches other numbers, and can wait for an outside judgement; `round` now needs `--because`.
- What only you decide (`autopilot start`, `discover accept`, `memory forget-all`, `evolve trial`, `activate`, `rollback`) runs only right after the guard asked about exactly that, or in your own terminal.
- `case.mjs`, `loop.mjs`, `plan.mjs`: records for hard questions, measured improvement and checked plans. They survive compaction.
- `autopilot.mjs`: a development batch that goes from task to task - chooses, hands out, judges, keeps or takes back, looks for more - in the modes `discovery`, `assisted` and `autonomous`. It changes nothing until you set `autonomy.mode`. The guard refuses edits and commands outside the limits while it runs.
- `reason.mjs` and the skill `weigh-options`: choose how much thinking a task deserves, compare ways that differ, prove what they rest on, have the choice criticised in a few rounds, and go on from a failure with another approach. `autopilot` uses it for every task.
- Ideas say what they rest on: `supported`, `original` or `speculative`. Invented demand is refused.
- The guard also sees commands behind `timeout`, `nice`, `npx` and the like, and those of the `Monitor` tool. The records in `.git/ai-kit-learning` are closed to direct edits.
- `verify.mjs` keeps a short history of its runs inside `.git`.
- New settings, all optional: `hygiene`, `memory`, `discovery`, `reasoning`, `autonomy`, `evolution`, `experiments`.

## 0.2.0
- Hooks judge the checkout the work is in, also after a session entered a worktree. `node .ai-kit/parallel.mjs` shows shared files and merge conflicts between checkouts.
- `node .ai-kit/where.mjs <file path>` prints an outline with line ranges.
- `node .ai-kit/run.mjs <command>` keeps a command's whole output in a file and prints the exit code, the failing lines and the end. `verify.mjs` does the same for a failed check.
- The session start names uncommitted files and other checkouts.
- Updates: refuse a downgrade, undo everything when a step fails, keep a file you changed unless the kit's version changed too, show differences with `--diff`.
- Nothing to change in `config.json`.

## 0.1.0
- First version.
