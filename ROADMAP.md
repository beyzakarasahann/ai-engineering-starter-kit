# Roadmap

Goal: a system that finds what needs improvement, forms its own tasks, chooses a strategy, does the work, checks the result and learns from failures, with as little human help as is safe.

What it is for in the long run: every finished piece of work should make the next one a little better, and that has to be seen in the records, not believed. So the next improvement comes from a weakness that was seen; explanations compete; the measure is fixed before and out of reach of what it measures; what does not help is taken out; and what holds in several places counts more than what fits one. A longer instruction, another agent or another script is a cost, never by itself a gain. Nothing here claims more than its numbers, and no result widens a permission.

A capability moves to "Available" when it is in `template/`, has a test that fails without it, and was seen working in a real session. What is only planned is under "Next".

## Available
Extracted from a system in use and made configurable: independent auditor, documentation maintenance, progressive disclosure, context forking, path-scoped rules, just-in-time retrieval, dynamic context injection, deterministic hooks, session continuity, batch workflow (0.1); hooks that follow the work into a worktree, conflict check between worktrees, file outlines, updates between versions (0.2). [README.md](README.md) says where each one is.

The live sessions behind this list were in the source system. The kit's own version is covered by tests. Installing it, updating it from 0.1 to 0.2 and from 0.3 to 0.4, and removing it were tried on small throwaway projects. One live session worked through a batch on a clone of this kit (phase 2, below). Weeks of use in another project are missing.

Left out on purpose, because it depends on one project's frameworks: comparing API contracts with the documents, choosing browser tests from a page map, import rules between folders. An adapter per framework could bring these back.

## The phases, and how they are joined
| Phase | Brought | Where it stands in one piece of work |
|---|---|---|
| 1 Proactive intelligence | `discover.mjs`, backlog | where a task comes from, if you did not name one |
| 2 Recursive development | `autopilot.mjs`, `limits.mjs` | task after task without you, within limits |
| 3 Adaptive reasoning | `reason.mjs` | how much thinking, before anything is built |
| 4 Learning and memory | `memory.mjs`, `experience.mjs` | what is known at the beginning, what was learned at the end |
| 5 Improving the way of working | `evolve.mjs`, `skills.mjs` | which skill helps; what came back becomes a candidate |
| 6 Experiments | `loop.mjs`, `experiment.mjs`, `compare.mjs` | whether it got better, by measurement |
| 7 Several agents | `team.mjs`, `roles.mjs` | whether a plan is worth more than one agent |
| 8 Integration | `flow.mjs` | the way through all of them, the same by hand and in a run |

All eight are built and tested. Joined does not mean proven, and not all of it was reviewed by somebody else: see the next section.

## Known limits of this release
- **Not proven in a product.** `intelligence` was tried on copies of this kit, by sessions that knew it. Nobody has shown yet that people work better or faster with it.
- **Reviews end somewhere.** Every phase up to 8 was reviewed once by somebody else. The repairs after the last review were looked at by nobody but their tests.
- **The agent has to take the way.** `CLAUDE.md` and the skills ask for it; no hook forces `flow.mjs`, and nobody has seen a new session do it unasked. The checks and guards hold either way.
- **Agents cost more than they look.** Measured on four plans: about 40% less time for 50% more tokens, the same result, too few to be sure. The coordinator's own time was not measured.
- **Not seen live**: the guard with several agents at work, a second agent after a failed one, the light model, a run of `autopilot` that hands out steps, the modes `discovery` and `assisted`.
- **Estimates are guesses**: efforts, urgency, weights and the limits between levels of thinking are not calibrated.
- **Platforms**: developed on macOS, tested by CI on Linux; Windows is not tested.
- **The guard is no sandbox.** It reads commands and stops mistakes, not somebody who sets out to get past it. Protect the main branch on the server too.
- **Records stay in one clone** and are lost with it, except what you share or export.

Limits of single scripts are in [template/.ai-kit/README.md](template/.ai-kit/README.md#limits), those of each phase in its section below.

## On trial
In `template/`, but not proven. The component `trial` is off unless asked for.

| Part | Known | Missing |
|---|---|---|
| Model choice, as instructions for agents | two questions, one run per model: the small model found things, the middle one explained causes | more questions; a blind comparison. Claude Code has no router, so nothing enforces it |
| `parallel-work` skill | one real session read it and rightly advised against parallel work | a real task that ran in parallel and was integrated |
| Instructions for the compaction summary | the hook prints them | their effect on a real compaction |
| `run.mjs`, the output filter (always installed) | on this kit's own tests (one run each) the printed text was a small part of the raw output and held the failure | whether sessions use it unasked, and the effect on a whole task |
| Wording that starts the `investigate` skill (always installed) | with the old wording a session did not use the skill | a session that uses it with the new wording |

Tried and rejected: a limit on command output (`bashOutputMaxChars`). It saved context, but in a live test the failure and the last line of a failed command were gone. Instead, `run.mjs` keeps all of it in a file and prints the failing part.

## Built in 0.3 and 0.4, experimental
In the component `intelligence`, off unless asked for. Each has tests. What is missing before it counts as available:

| Capability | Part | Missing |
|---|---|---|
| Continuous Codebase Hygiene | `hygiene.mjs` | findings that led to verified changes; a periodic run that nobody has to start |
| Advanced Reasoning | `hard-question`, `case.mjs` | hard questions with known answers, with and without it |
| Multi-Agent Reasoning | agent `advisor`, views in `case.mjs` | the same questions, with the cost; it stays limited to three advisers until that shows a gain |
| Evaluator-Optimizer Loops | `optimize`, `loop.mjs` | more than the one real improvement so far (the session start, phase 8) |
| Quality Intelligence | `quality.mjs` | a second measurement after some weeks of work, to see whether the trend says something |
| Persistent Engineering Memory, Memory Quality (phase 4) | `memory.mjs` | some weeks of use: how many records are wrong, stale or never used |
| Continuous Learning, Experience Extraction (phase 4) | `experience.mjs` | a real product; what it learns from reviews, runs of checks and reversals outside of tests |
| Context-Aware Retrieval (phase 4) | `relevant` | how often the right record is missing, or a useless one shown |
| Failure Pattern Recognition (phase 4) | `patterns`, `recall` | a weakness that stopped after it was recognised |
| Feedback-Driven Learning (phase 4) | `remember`, `typed` in the guard | a live session that notices a correction by itself; an owner who finds the order better afterwards |
| Skill Opportunity Discovery (phase 5) | `opportunities` in `evolve.mjs` | records of a real product: how many proposals are worth a draft |
| Candidate Generation, Lifecycle, Evaluation (phase 5) | `evolve.mjs`, `evolve-skills` | a candidate that was tried in real tasks and went better than without |
| Existing Skill Optimization (phase 5) | `evolve.mjs review` | a skill that got shorter and worked as well |
| Skill Composition (phase 5) | `skillsFor` in `skills.mjs` | whether the right skill leads, seen in live tasks |
| Prompt Evolution Foundation (phase 5) | `wording`, targets `method:` and `strategy:` | a wording that beat the kit's own |
| Autoresearch Engine, Evaluator-Optimizer (phase 6) | `loop.mjs`, `optimize` | one real improvement in a product; a round where an outside judgement led to a better result |
| Baseline and Candidate Comparison, Behavioural Skill Evaluation (phase 6) | `experiment.mjs` | a comparison with an answer; the first one was inconclusive |
| Prompt and Strategy Optimization (phase 6) | `subject` and `lens` in `experiment.mjs` | any comparison of two prompts or strategies; only skills were compared so far |
| Multi-Objective Evaluation (phase 6) | `compare.mjs` | an owner who agrees with its verdicts; weights and limits are a guess |
| Experimental Learning Records (phase 6) | log `experiments`, `experience.mjs` | an idea that was not repeated because of them, outside of tests |
| Best way per kind of task (phase 6) | `experiment.mjs methods` | enough finished tasks of a real product |
| Self-Improving Workflows | `learn.mjs` | enough recorded runs; a failure that stopped after its remedy |
| Autonomous Planning | `plan-work`, `plan.mjs` | several plans, to see whether revisions become fewer |
| Proactive Opportunity Discovery | `improve-codebase`, `discover.mjs look` and `propose` | a live session that runs the new skill; an owner's answers to a real list: how many of the top entries are accepted? |
| Adaptive Discovery Strategies | `perspectives.mjs` | several projects of different kinds: were the chosen sides the right ones? |
| Opportunity Prioritization | `worth` in `backlog.mjs` | the same answers: does the owner agree with the order? The weights are a guess |
| Persistent Backlog, Duplicate Prevention | `backlog.mjs`, `.git/ai-kit-learning` | how often it refuses something that was new, or lets a repetition through |
| Task and Prompt Generation | `discover.mjs brief`, `prompt`, `next --json` | a generated task done by a session that knew nothing else |
| Recursive Development Engine (phase 2) | `autopilot`, `autopilot.mjs`, `limits.mjs` | a batch in a real product; a task in a live session that fails and is taken back; whether the next choices get better by what a run learned |
| Autonomy modes and limits (phase 2) | `autonomy`, the guard hook | a live session that runs into a limit; a batch in the mode `assisted` with an owner |
| Adaptive Reasoning, Complexity and Risk Assessment (phase 3) | `reason.mjs`, `assess` | whether the level fits: the limits between the levels are a guess, seen on nine entries of this kit |
| Generate, Criticise, Refine; Alternative Evaluation (phase 3) | `weigh-options`, `reason.mjs decide` and `critique` | the same tasks with and without it: is the result better, and what does it cost? A decision with an independent `advisor` |
| Assumption Verification (phase 3) | `decide`, `beliefs` | a false belief that was caught before something was built on it |
| Creative Product Reasoning (phase 3) | `basis` in `backlog.mjs`, questions in `perspectives.mjs` | an original idea that an owner wanted |
| Strategy and Skill Selection (phase 3) | `skillsFor` | sessions that load what was named, and nothing else |
| Failure-Aware Reasoning (phase 3) | `failed` in `reason.mjs`, `failureOf` in `autopilot.mjs` | a live task whose second, different approach succeeds |
| Adaptive Orchestration, Task Scheduling, Parallel Execution (phase 7) | `size`, `schedule` in `team.mjs` | one comparison was made, see below: four plans, one repository. Larger plans, and the tokens of the coordinator, are not measured |
| Dynamic Specialization, Context Isolation (phase 7) | `roles.mjs` | whether a role changes a result; a step whose agent lacked something it was not told |
| Model and Skill Routing (phase 7) | `modelFor`, the guard | a step done by the light model. The guard sees to the model of the call; nothing changes the model of a session |
| Result Integration, Failure Recovery (phase 7) | `collect` in `team.mjs` | a second agent that succeeds after a failure. A live result was refused once, by the gate, and taken over by hand |
| Collaborative Reasoning (phase 7) | `reason.mjs ask`, `view` | a live decision in which an independent proposal won by its evidence |
| Learning From Agent Performance (phase 7) | `record`, `caution`, `sharing` in `learn.mjs` | some dozens of handed-out steps |
| Integrated Autonomous Engineering (phase 8) | `flow.mjs` | a session that takes this way by itself; some weeks of everyday work in a real product; a comparison with and without |
| Advanced Evaluation (phase 9) | `evaluate.mjs`, `hollow` in `state.mjs` | a mistake in a product that `probe` showed and a review had missed; whether people act on what it names; `trust` on a reader |
| Product and Visual Intelligence (phase 10) | `interface.mjs`, `browser.mjs`, skill `design-interface`, more questions and leads in `perspectives.mjs` | a screen of a product that its owner finds better afterwards; whether the blind reader agrees with people |
| Context and Knowledge (phase 11) | `context.mjs`, used by `flow.mjs` and `where.mjs` | the share of files its lists named in twenty real tasks of a product; fewer tokens for the same result |
| Execution Efficiency (phase 12) | reuse and parallel checks in `verify.mjs`, `efficiency.mjs` | two weeks of a product with the time saved and no failure that a taken over result had hidden |
| Long-Horizon Planning (phase 13) | `roadmap.mjs`, joined with `flow.mjs`, `autopilot.mjs` and the start of a session | one objective of a product carried over a week and at least one revision that evidence forced |
| Between projects (phase 14) | `exchange.mjs`, records in `memory.mjs` | a lesson of one real project that helped in another, counted there |
| Self-evolution (phase 15) | `evolve.mjs`, `experiment.mjs`, `evolve-skills` | one change of the way of working that went through trial and activation in a real project, and was watched for at least five tasks after it |
| Installation and entry points (phase 16) | `kit.mjs`, `bin/ai-kit.mjs` | somebody who has never seen the kit installs it, repairs a fault and takes an update back by these texts alone |

Known limits, for later: names are compared without understanding the language; the score in `discover.mjs` is an estimate and no measured benefit; a backlog leaves its clone only by `export` and `import`; commit subjects decide what counts as a repair.

Phase 1, proactive engineering intelligence, is the five rows from Proactive Opportunity Discovery to Task and Prompt Generation. Tried so far, by the session that wrote it: one look at this kit and one at a large foreign repository; four hand-written ideas for the kit, of which two were refused for the right reason.

Ideas taken from others, without their code: [claude-loop](https://github.com/sour4bh/claude-loop) (leave a side that yields nothing new), [claude-loop-engineering](https://github.com/iamarvindh/claude-loop-engineering) (what was handled or ruled out is not brought up again), [ECC](https://github.com/affaan-m/ECC) (the problem and its proof before the solution), [oh-my-claudecode](https://github.com/Yeachan-Heo/oh-my-claudecode) (criteria that an executor can check). Not taken: their loops, agent teams and state folders, which would be a second orchestration.

### Phase 2, tried once
A live session worked through a batch of two tasks on a throwaway clone of this kit: it looked, handed in its own findings, built, proved and committed both, and went from the first to the second without a question, in a little over two minutes, after having read the code in the first attempt. Both were real mistakes in this kit. Before that the first attempt had stopped at once, because a new session was taken for one that had found nothing; that is repaired. So are two faults the session reported: the engine took its own work for the owner's approval, and for a sign of an unstable project.

Seen only in tests with real scripts and repositories, not in a live session: revision, taking back, halt, the limits for time and lines, refused edits, continuation by the `Stop` hook, resuming in the middle of a task. The modes `discovery` and `assisted` too. Not seen at all: a compaction during a run, a change of the interface, a batch longer than two tasks.

Ideas taken from others, without their code: [autoresearch](https://github.com/uditgoenka/autoresearch) (a failed attempt is recorded and reversed by a commit), [ralph](https://github.com/snarktank/ralph) (the state is on disk, one task at a time), [claude-loop](https://github.com/sour4bh/claude-loop) (looks without a result end the run), [claude-loop-engineering](https://github.com/iamarvindh/claude-loop-engineering) (limits first, stuck work goes to a person), [oh-my-claudecode](https://github.com/Yeachan-Heo/oh-my-claudecode) (what failed before the task is not blamed on it). Not taken: endless loops from outside with permissions switched off.

Known limits: one run per clone at a time; a file written by a script is judged only at the end of its task; time is checked between steps; cost is not measured; an agent rates its own ideas, and only the proof is checked.

### Phase 3, what was tried
By script and in tests: the choice of the level, every refusal of a draft or criticism, the reopened decision after a failure, the limits. By the session that wrote it, on a clone of this kit: a real mistake (the kit's own documents were reported to the owner as false statements of the project) went through the cycle and was assessed as *direct*; and one open question went through two rounds at the level *advanced*, where the criticism found that the question the owner confirms did not say how size is judged. It says so now. That is two cases and no proof that reasoning got better.

Not seen: a live session that uses `reason.mjs` without having written it, an `advisor` as critic, a failure followed by another approach outside of the tests, what it costs in tokens.

An independent agent reviewed the hooks of the run twice, by attacking installed copies. The first time it got around the limits in five serious ways, among them a commit without its task line, another branch, and a command behind `timeout`. The second time these were closed and two serious ones were left: a commit under the name of another task, and a forbidden command written down as a check. Both are closed, each with a test that refuses it. A third, narrow look confirmed that and found two smaller mistakes about which session a run holds when several start one; that repair was looked at too, and a late yes of the owner could still start a run whose session had no limits until its second step. Now a start hands out no task, and whoever asks for one is in the run; a fourth look confirmed that. What stays open is what a guard that reads commands cannot see: a script that hides what it does. `done` looks at the commits for that.

Ideas taken from others, without their code: [superpowers](https://github.com/obra/superpowers) (the cause before the repair; after repeated failures question the approach and not the detail), [ECC](https://github.com/affaan-m/ECC) (advisers get the question and not the conversation; when not to ask them), [oh-my-claudecode](https://github.com/Yeachan-Heo/oh-my-claudecode) (assumptions graded by proof, look for what is missing, serious findings with evidence). Not taken: three or more agents for every decision, loops until a critic agrees, approval of every design.

### Phase 4, what was tried
The session that wrote it ran two real tasks on a temporary clone of this kit, both faults of the new memory itself. In the first one an approach failed, unplanned: new lines in a test changed what a later line of it counted. The run recorded what had failed, the cause, and what that test relies on. In a second run, the next related task was given both records. The new test got a store of its own because of it, and the task passed at the first try. That shows the way from one task to another. It does not show that work gets better: it is one pair of different tasks, done by whoever wrote the memory.

The trial found more than its tasks: a quote was taken for a proof of any sentence (it is an observation now), a failed check was filed as a weakened one, and a failure was named after the check and not the test. All repaired, with tests where a script decides.

Recognising words that a person typed was tried once on the log of a real session: typed words were found, pasted ones and those of another agent were not. That log is not documented and can change; then the answer is "not heard".

The same independent agent attacked the memory. No mode, gate or protected place was opened. It did get a password out of a failing check into the records, and an agent's reading of half a sentence counted as the owner's wish and lifted an entry over `minScore`. Both are closed, with two smaller ones, each with a test. A second look confirmed them and let the memory be used in unattended runs; three smaller gaps it named (a quoted password with spaces, an authorization header, "done" counted as the owner's yes) are closed with tests. Patterns will never catch every secret: read a lesson before it is shared.

Seen only in tests: learning from decisions, dismissals, reversals, reviews, check runs, loops, plans, cases and skills; recurring failures; contradictions; the effect of a preference on the order. Not seen at all: a live session that uses the skill `remember`, records after weeks of work.

Ideas taken from others, without their code: [ECC](https://github.com/affaan-m/ECC) (small records with one trigger, certainty that grows with evidence, project before general, recalled records are context and no instructions), [EvoSkill](https://github.com/sentient-agi/EvoSkill) (failed proposals with their reason are input for the next one; extend what exists before adding), Claude Code's memory (one fact per record, with why and how to apply). Not taken: recording prompts and tool calls, an agent that analyses in the background, promotion to all projects by itself.

### Phase 5, what was tried
One genuine lesson of this repository became a candidate. Six commits (`58f9588`, `66bfb5b`, `ab57a29`, `fc7d681`, `1046a54`, `d663575`) repaired, among other things, text that a script had judged by the one example at hand: another spelling got through, or harmless words were refused. The session that wrote phase 5 read them, entered the pattern and wrote `test-text-patterns`. Its form was checked; it is on no trial, evaluated by nothing and not active.

The same session then followed its steps once, on the safety check it had just written for `evolve.mjs`: 12 of 23 forms that loosen a control got through, and 1 of 13 harmless sentences was refused. The check now splits the text first, and most of these sentences are its test. That is one use by its own author and says nothing about other tasks. The candidate lives in the records of one clone, not in this repository.

Seen only in tests: every proposal from recorded tasks, the trial with two halves, activation, rollback, a worse version that stays out. Seen in an installed copy with real hooks and a run: a wording on trial reaches one task and not the next. An independent agent then attacked it and found four serious gaps: a shell loop or variable got past the owner's question, another spelling of a name opened a protected skill, taking a skill back deleted files beside it, and extra rights got in at the head of a file. All are closed with tests, with six smaller ones. Nobody else has looked at these repairs yet.

Limits that do not block:
- Contradictions and copies are compared by words. Two sentences that disagree in other words are not seen.
- A trial sees acceptance, tries, minutes and lines. It does not see how good the result is.
- A skill on trial reaches only tasks of a run. Whether the agent followed it is what the agent says with `--skills`.
- Unnecessary searching and long output are seen only where a task failed or was skipped because of them; nothing measures tokens.
- Prompts that needed a question back are not recognised: no record holds that.
- Activated wordings are in one clone. An activated skill travels with its commit, its evidence does not.

Ideas taken from others, without their code: [superpowers](https://github.com/obra/superpowers) (see it fail without the skill first; the form of a rule follows the kind of failure; no skill for what a script can enforce), [autoresearch](https://github.com/zircote-plugins/autoresearch) (fixed baseline, cases that should and should not open it, keep or discard), [EvoSkill](https://github.com/sentient-agi/EvoSkill) (improve before adding, show what was turned down), [ECC](https://github.com/affaan-m/ECC) (groups of small lessons become one skill).

### Phase 6, what was tried
**Controlled comparison** of `test-text-patterns`, with and without its text: five small tasks written for it after defects of this repository and ones like them (which output speaks of a failure, hiding secrets, test files, secret files, `git push`), two of them held back. Ten agents, one per job, each in its own folder and told of no comparison; four hidden checks per task, fixed before. One round.

| | with it | without |
|---|---|---|
| tasks with all checks passed | 4 of 5 | 3 of 5 |
| checks passed | 19 of 20 | 18 of 20 |
| tokens per task, as the app reports them | 54,613 | 53,218 |
| lines written per task, with tests | 104 | 63 |

Verdict: **inconclusive**. One task more is what chance brings in every second time. All five workers with it left a test file, none without it did; no check counted that. The minutes (1.0 against 2.3) are no evidence: at least two workers without it were held up by a hanging command. The candidate is still a candidate, on no trial and not active.

What this does not show: work in a real repository, other models, whether the skill loads by itself (its text was put into the task), or fewer repairs later, which is what it promises. The tasks and checks were written by the session that also wrote the skill. Three of the five tasks were solved fully by both sides, so harder ones would say more.

Seen only in tests: an improved, a worse and an equivalent verdict, a second round, held tasks that stop an improvement, outside judgements, results that become lessons. Nobody else has reviewed phase 6 yet.

Limits that do not block:
- Files that a check names are fixed only with their absolute path, and not what these files load.
- That workers are separate and blind is up to whoever hands out the work. Tokens, minutes, corrections and questions are what that session enters.
- Many measures are compared at once, without a correction for it.
- `methods` compares tasks that were not comparable. It finds questions, not answers.

### Phase 7, what was tried
**One live plan** on a clone of this kit, coordinated by the session that wrote phase 7: tests for three modules that had none. The plan was judged worth two agents; they worked at the same time in their own checkouts while the coordinator did the third step. Both results were accepted at the first try and joined, and the check of the whole plan passed. No checkout or branch was left. The agents needed 44 and 46 seconds and 62,520 and 66,556 tokens, as the app reports them. One of them found a real bug in `where.mjs`, which is repaired. The tests are part of this repository now.

What this one plan does not show: that it was faster or better than one session alone (measured afterwards, see below); the light model; the rules of the guard, because the session was not started in the clone and its hooks were not active; a failed step; a run of `autopilot` with agents.

Seen only in tests, with real checkouts, commits and hook input but stand-ins for the agents: refused results of every kind, a second attempt, combinations that do not fit, two commands at the same moment, interrupted commands, limits for agents, an `autopilot` task shared out and taken back, independent proposals.

An independent agent attacked it with real commands and refused it four times. First round, nine serious findings, among them: a branch of the same name was deleted, work was lost when a checkout had been deleted by hand, an agent that left out `cd` was held by no rule, a step on a folder hid the risky files in it, two commands at once overwrote each other's plan. The later rounds were about joining: it brought back commits the coordinator had undone, and touched work that was not committed. It was rebuilt so that results are joined in a checkout of their own. The fifth round approved it (`deeff81`); its four small notes were closed afterwards without another look, one of them with a test of its own.

Limits that do not block:
- Efforts, files and `uses` are what the agent wrote into the plan. A wrong list of files is found when the result comes in, not before.
- Dependencies are seen in import lines that name the file, and in the history. Two steps can still rest on different ideas; decisions are compared by words.
- No script can stop an agent or see its tokens. `team.maxMinutes` only reports; `team.maxTokens` counts what was entered.
- An agent can still commit through the shell in the checkout of another step; its edits there are refused, and a result with foreign files is refused.
- An agent's command that reaches its checkout through a shell variable is refused, because the guard cannot read it. The words it gets use the plain path.
- A plan is worked on by one session. A second session on the same branch would coordinate the same plan.
- `record` and `methods` compare steps that were not alike. Only an experiment can say that working together is better.

### Alone against together
Four real pieces of work on this kit, each of two independent steps, done once by one agent and once by two agents side by side: two repairs, two small features, and twice tests for two modules. Twelve agents of the same type, with the same facts and rules, who knew of no comparison. Their results were judged by 61 checks that they did not see, fixed before the start. 32 of them are mistakes put into the code, which the new tests had to notice; the others ask for the new behaviour, or that the old one stays.

| | alone | together |
|---|---|---|
| checks that hold | 61 of 61 | 61 of 61, after one step was taken over by hand |
| time, sum of the four | 30.3 min | 18.3 min, joining included |
| tokens, sum of the four | 409,000 | 617,000 |

So about 40% less time (20 to 47% per plan) and 51% more tokens (37 to 68%), and no difference in the result. `compare.mjs` calls it *inconclusive*: four plans do not settle that the results are equally good, and the differences in time and tokens come up by chance in 6 of 100.

What limits it:
- The kit itself had advised against agents for all four (steps too small, 13% to gain with one agent beside the session). That advice was switched off for the experiment. Its estimate is for another arrangement than the one measured, where two agents worked and the session only joined; tokens it does not mention. The rule that followed: see below.
- In one plan the computer fell asleep while the lone agent waited for a test run of its own. Its time counts only until its commit, which favours working alone.
- The time and tokens of the coordinator, and of writing a plan with separate steps, were not measured. Neither was the time of taking over the refused step. Both favour working together. The next comparison cannot leave them out: `experiment.mjs enter` asks for them.
- The experiment ran longer than its 120 minutes because of that sleep, so `experiment.mjs` no longer accepted the results; the fixed checks and `compare.mjs` were run directly.
- The gate refused one correct result: a test about skipped tests contains the words of a skipped test. The lone agent's version is reported in the same way. A person has to look at such a file.

The results are part of the kit: blocks with `~~~` and decorators in `where.mjs`, more kinds of skipped tests in `hygiene.mjs`, `parallel.mjs --json`, `discover.mjs export` and `import`, and tests for `compare`, `integrity`, `loop` and `case`. Those who wrote the tests found real mistakes, which are repaired with a test each: the body of a private key, a Turkish password name and a password with an @ stayed in records; a sinking coverage limit was hidden by one that stayed; a new case could be deleted at once when its id had only digits; sources could name lines that do not exist; a loop could say "met" and "take it back" together; a gain and a loss of equal weight were called no difference. The three that were left open then, names in quotes, `.5` and `10-20` as numbers, and changes of the backlog without a lock, are repaired too.

**What followed for the decision.** `team.mjs size` now weighs time against tokens: 52,000 for each agent that reads itself in and 6,300 for a unit of work, both from the sums above. A plan like the four measured ones (two steps of middle size) comes out as about a third shorter for half as many tokens again: alone normally, together at `urgency: high`. Larger steps are shared out also without hurry, and with `low` nothing is, for speed. These start values rest on four plans of one repository; how well they predict has not been tried on a plan that was not used for them.

**The review of what came after `deeff81`**, by an independent agent, refused it once: a coverage limit that sank could hide behind a lower one of the same name in another scope, which made that gate weaker than before, and the cost of a failed agent disappeared when its step was reworded. Both are repaired, each with a test. Its five smaller notes are closed too, without tests of their own. Nobody has looked at the repairs again. The review only read `experiment.mjs enter`, `compare.mjs`, `case.mjs` and `where.mjs`, and did not look at the guard or the installer.

With that, phase 7 is complete as far as it was asked for. Not seen yet: the light model, a second agent after a failure, agents inside a run of `autopilot`, and the guard with live agents.

### Phase 8, what was tried
**What was missing.** The parts knew of each other only inside a run of `autopilot`. Everyday work got no assessment, taught nothing (`attempts.jsonl` was written by runs alone) and could be called done with an open loop or plan; a plan that was finished before its task lost what its agents had cost; a measurement was not part of the outcome; a session start did not name open decisions and experiments, and gave three next steps at once. `flow.mjs` closes these, and `autopilot.mjs` uses its functions, so there is one set of rules for both.

**Two real pieces of work** on a clone of this kit, with the kit installed there, by the session that wrote phase 8. An entry of the backlog: an export that nobody used, begun, refused once because nothing was checked, done. Then "make the session start faster": the way named a measurement, the loop found 306 ms, the script had asked git the same question 26 times; asked once per folder it is 172 ms (median of three times nine starts on one machine). `done` refused while the loop was open. The next task of that kind was shown what had helped. Both changes are part of this repository.

Seen only in tests: a failed approach that raises the thinking and is shown to the next task, a draft that is filled in, a measurement without a gain.

What this does not show: a new session that uses `flow.mjs` because `CLAUDE.md` names it; whether the assessment is right for work of a real product; whether anybody works better with it than without.

**The review of phase 8 and of the repairs before it**, by an independent agent, refused it once, for two dead ends in `flow.mjs`: after a full check that covered only a part, `done` could not be reached any more, and work that was given up stayed the next step of every session. Both are repaired with a test each, and so are its four notes, among them that a measurement of a failed approach was credited to the next one. It found no gate that became weaker, compared the coverage gate with both older versions on 200,000 random changes, and tried installing, updating and removing. Nobody has looked at the repairs again. It did not look at the guard with live agents, a really interrupted `collect`, or two sessions writing at once.

Limits that do not block:
- A task named in words has the effort and kind that the agent gives it, 2 and `task` when it says nothing. Failures of the kind `task` say little about a kind of work.
- One piece of work per branch.
- `draft` guesses parts from imports and history. It leaves what to do and how to check it empty, and `plan.mjs` refuses it like that.
- Expected and real cost of a plan are kept side by side in `plans.jsonl`. Nothing corrects the estimates by them yet, except the tokens per agent.

### Phase 9, what was tried
`probe` on the kit itself: of 40 deliberate mistakes in `compare.mjs` its tests noticed 35 in five seconds; of 14 in `evaluate.mjs` only 4, and the tests were extended for the important ones. Most of what was left were limits of numbers and wordings, so a low share is a list to read, not a grade.

The outstanding independent review of phases 1 and 3 to 6 refused them: three blocking findings, eight important, three small. The heaviest: "improved" from three tasks, by a formula for large groups; checks of an experiment that could be exchanged; a serious objection that vanished when the same draft was handed in again. All are repaired, each with a test in `test/verdicts.test.mjs`. No test had covered any of them, which is what this phase is about.

Not tried: `trust` with a real reader, `trend` and `hold` over weeks. The mistakes are small and textual: a wrong idea, a missing case or a race is none of them.

### Phase 10, what was tried
A page with eleven faults put in on purpose: all are named in a real browser, the sound parts beside them are not. The first version measured a phone by letting the browser behave like one. It zoomed out until the page fitted, and a page four times too wide counted as 16 pixels too wide. Now a narrow window is used.

Not tried: the whole loop of the skill on a product, a blind reader with real pictures, a page behind a sign-in, Windows and Linux. Contrast on pictures and gradients is counted and not judged. Movement, focus order and what happens after a click are for whoever looks.

### Phase 11, what was tried
29 past commits of this repository, lists of 8 out of 28 files: of the files each commit changed, the list held 67%, and the 8 files that change most would have held 41%. The first run already looked like this, and nothing was tuned afterwards. It takes a second. That is a small repository whose commit subjects were written by whoever knew the answer, so a real task in a large product will be harder; `context.mjs check` says how it is there.

Not tried: whether a session that gets the list reads less or works better. Claude Code itself notices when an unchanged file is read a second time in one session; the kit does not track reading.

### Phase 12, what was tried
`efficiency.mjs sessions` on the sessions that built this kit: 182 hours from first to last line, 3.7 of them work, 1.4 of those in tools. The largest finding: 37 answers of more than 20,000 characters were 30% of everything read, mostly several files printed by one command. Files read again unchanged were too few to name.

Not tried: checks side by side in a product. A check that needs a running service and does not say `"reuse": false` can be taken over although the service changed; for that there are the time limit, `--fresh`, CI, and high risk, which always runs everything.

### Phase 13, what was tried
Only tests with small repositories: a task taken through each state, a milestone reached with tasks left over, an assumption that stopped being true, failures in a row, the owner's question before the proof gets weaker. No objective has run over real days yet. Whether the milestones an agent writes are good ones, no script judges.

### Phase 14, what was tried
Two throwaway projects in a test: three lessons marked, two taken, one confirmed, the rest taken back. The test found that the name of an organisation in front of a package was not recognised; it is now. No real lesson has moved between real projects, so whether one is of use elsewhere is not known.

### Phase 15, what was tried
The life of a change was there since phase 6; read again, five gaps were closed: the measure could change during a trial, harm in one kind of work was hidden by the sum, two changes could run into each other, nothing ended a series of failed attempts, and nobody looked at the whole. Tested with invented records. No change has gone from an observation to an activation in a real project, so nothing is known about whether the way of working improves by this.

### Phase 16, what was tried
Throwaway projects: each fault is made and has to be named, an update with other components is taken back and git sees no difference, a first installation as well. What a session pays was measured there and is in the README. Only Claude Code is supported; no other environment was tried, so none is named. No setting has been renamed yet, so the move of settings is tested with an invented one. Windows is still not tested.

### Phase 17, what was tried
Built into `evolve.mjs`, with the counting in `improve.mjs`: no second memory, queue or experiment. Tested with invented records in throwaway projects: a too long reading list is found, a shorter one tried on every other task, kept, and taken back when later tasks fail; one that does harm is dropped; without a merged permission nothing is tried. Replayed on this kit's own records: no recorded task, one experiment without an answer that cost 539k tokens, and two sessions, too few for a pattern. So the engine found nothing here and rightly changed nothing.

| Part | Enforced | Instruction | In use | Not verified |
|---|---|---|---|---|
| Looking back, finding weaknesses | three tasks and a third of those that could show it | using the skills' names in `--skills`, saying which lesson helped | this kit's few records | whether the signs name what an owner would name; the limits are a guess |
| Trying by itself | the fixed list of settings, merged permission, one at a time, back when worse | - | tests only | one value that was kept in a real project |
| Depth of thinking | never less for high risk | writing the decision | tests only | whether fewer tasks fail first |
| Lessons | dropped only if a script wrote them and it is allowed | - | tests only | whether lessons help at all: tasks with and without them differ |
| Skills together | proposed only if better than one alone, where that is known | following the hand-over | tests only | any combination that is better |
| Ending | open candidates, repeated ideas, rest after three | reading `engine` | one experiment | whether improving costs less than it brings |

That the kit improves itself is therefore a mechanism and no result.

A reader who had not built it rejected the first version: five serious findings and seven smaller ones. The heaviest: a branch could permit itself to change settings by naming itself as the base, or loosen the measure; finishing a task on another branch threw a kept value away; tasks to which a setting made no difference were counted; one broken record stopped `flow.mjs begin`. All twelve are repaired and have tests. A harmful value was kept far too often after six tasks (a third of the simulated trials), so a decision now takes twenty tasks on each side unless it is clearly worse before. That is slow: most projects need weeks for one value.

### Phases 18 to 20, how far each one is
| Part | Enforced | Instruction | In use | Not verified |
|---|---|---|---|---|
| 18 A run of some hours | one yes with every number, time without pauses, only tasks that fit, a share for the closing, putting aside what needs the owner | going on until STOP, looking again, `--needs` | tests only, minutes and not hours | one night in a real product; how often a permission prompt of Claude Code stops it |
| 18 Without a window | - | `claude -p "/improve 1h"` | never | everything about it |
| 19 Judging ideas | the demands of the table in the README | honest ratings, real alternatives | tests only | whether better ideas come out |
| 19 Task texts | what is known is in them, `--missing`, `--useful` | using them | tests only | whether fewer tasks fail first |
| 20 The page, rebuilt for beginners in two languages | only this computer, a key, a ticket that works once; it can hold work back (pause, stop, no, not now) and nothing else; no secrets in what it is told; both languages complete, no technical words on the simple pages | - | looked at in Chrome at 375 and 1280 pixels, light and dark, with invented and with empty records | other browsers, Windows, Linux; a screen reader; whether somebody understands it who did not build it |

### Phase 24, how far it is
`intent.mjs`, the first page of the dashboard and a line in `CLAUDE.md`. Built apart from the run of pilot 1.

| Part | Enforced | Instruction | In use | Not verified |
|---|---|---|---|---|
| What a sentence is taken for | - | using it for short or unclear ones; the conversation comes first | tried on eleven real sentences of an owner: about two right at first, ten after a repair that was made for them | sentences nobody here has seen |
| What was not allowed | in its own answer: a mention, a guess or a lesson never counts as a yes | keeping to it; guard and checks stay | tests only | words nobody thought of, in both directions |
| Learning from corrections | only what the guard heard the owner say changes an answer | writing the correction down | tests only | whether mistakes get fewer |
| Numbers | "not known yet" instead of zero | judging with `was` | none: no finished work is recorded here yet | whether owners need fewer messages |

68 sentences were written before the code, 30 of them held back: 29 of these right. That says little, because the same session wrote sentences and code; the real ones showed it. Limits that do not block: two languages; words and not meaning; messages of another session in the same folder at the same time are counted along.

### Phase 25, prompt debt: how far it is
What the owner has to say again and again, why, and whether it gets less. A part on top of memory (4), evolution (15, 17) and the page (20); no second memory.

| Part | Enforced | Instruction | In use | Not verified |
|---|---|---|---|---|
| Finding repetitions | only messages marked as a person's; three times on two days; no text is stored | `join` for other words | replayed on the sessions that built this kit: 28 messages, 17 repeated instructions, nearly all of them real; without the filter for headings most were noise | other languages; people who type instead of pasting briefs |
| Cause | counted from records and from the day a sentence came into `CLAUDE.md` | - | the same replay: almost all were written down nowhere | whether the named cause is the real one |
| Keeping a wish | your yes to the sentence, place and end; nothing that loosens a control, by patterns | asking once, in one list | tests only | how often the patterns miss a wording |
| Contradictions | length, language and negation, where the places meet | which one holds is asked | tests only | every other kind of contradiction |
| Fewer afterwards | five days on each side, little chance, the cautious end of the old rate | - | tests with invented numbers | that any repetition got less in a real project |

So it is shown that repetitions are found, and not that they end. That takes approved wishes and some weeks. Known and left: wishes already in `CLAUDE.md` are judged from the day git knows; a session that is deleted before anything read it is not counted; the categories of a long message go by its opening only; the detailed page is partly English in Turkish, as the other detailed pages are.

### Phases 21 to 23, how far they are
Discovery and value were made better by taking away: no second engine, no portfolio of its own, no new skill.

| Part | Enforced | Instruction | In use | Not verified |
|---|---|---|---|---|
| 21 Discovery | what is reproduced, observed, supported, inferred or a bet is told apart by the evidence, not by whoever had the idea; findings that name no action are gone | the questions of each side; one cause behind several places | pilot 1: the list was worth nothing to a reader, and was changed afterwards | whether it is worth something now |
| 21 Asking about new features | at most three, only additions that are no bet and worth their work by their own ratings; an answered one is not asked again; the yes is given in Claude Code | rating honestly | the page looked at with an invented shop, 375 and 1211 pixels, dark; two ideas for this kit wait for the owner | how many of the asked ones get a yes |
| 22 Value | `worth`: asked after two weeks; an answer needs what was seen, a "no" what was misjudged; it moves the order slowly and no limit | finding out before asking the owner | tests, and the page with invented records | that anybody answers; that choices get better |
| 23 First minute | - | - | the README rewritten, the rest in `docs/`, a comparison with Claude Code alone on an invented project (no gain, about twice the time; removed as too easy); four tools read, none tried | somebody new who installs it by the README alone |

Left out on purpose: a score of its own for a set of ideas (the order and "goes first" do that), research on competitors by itself (only with `discovery.web`), and more ways of thinking. Open: use in a real product over weeks; a licence, which the owner chooses.

### What the kit found in itself on 23 December 2026
Its own records gave the first three, two independent readers the rest; all are repaired in `template/` with a test that failed before.

| Weakness | Where | Now |
|---|---|---|
| Two tasks took 3 minutes where 10 and 20 were expected, and nothing was learned from fewer than three; the best entry was refused for one minute | `time.mjs` | each finished task moves the estimate |
| The file with the search patterns was taken for an interface, a server and a database | `perspectives.mjs` | a pattern is not what it looks for |
| `defer` with a day in the past, or an imported file, opened what the owner had rejected, also in a run | `backlog.mjs` | one rule for both ways; an old no is not taken up again by a run |
| "two and a half hours" was 30 minutes, "work by yourself" became work on itself | `time.mjs` | understood, or refused with the reason |
| "merge the two lists" counted as permission to merge | `intent.mjs` | only what hands something over, in the wordings that are known |
| A command of an hour counted as 15 minutes | `limits.mjs`, `run.mjs` | counted for what is started through `run.mjs` and for the checks; any other long command still counts as silence after 15 minutes |

Open, and the owner's: 7 of 432 real commands were refused because of words inside a quoted text that is only written to a file; the guard reads such text on purpose. Repairing it would loosen the guard. What every session reads has grown from 7,044 to 7,375 characters since the pilot.

### The review of phases 9 to 16
Two readers who had not built it tried to break one half each, in throwaway projects. They rejected both: 20 serious findings and 14 smaller ones. The heaviest: a check counted as passed although built output, a local file, the environment or a document had changed; the budget of an objective could be won back by taking tasks out of the plan; taking an update back could write outside of the repository; names the text called refused could leave the project; an endless loop made by `probe` went on after it. The same two looked at the repairs once more and rejected again: five serious gaps were left or new, such as a folder nobody may read stopping every check, and tasks of the same words counted once. These are repaired with tests as well; nobody else has looked at this last round. Known and left: a `probe` that is stopped from outside leaves its temporary checkout, and `judged` belongs to the content at the time it is entered, not to what the reader had read.

### Phases 9 to 16, how far each one is
*Enforced*: a script or hook refuses. *Instruction*: the model is told to, and may forget. *In use*: seen in real work, not only in a test. Everything is implemented and has tests that fail without it.

| Phase | Enforced | Instruction | In use | Not verified |
|---|---|---|---|---|
| 9 Evidence | evidence counts only for its content; a check that proves nothing is no evidence | judging a requirement, weighing findings | `evaluate.mjs` on this kit | whether better numbers mean fewer faults later |
| 10 What people see | "done" on the interface without a look; a new serious fault as an improvement | taste, the comparison, who judges | test pages in a real browser | any page of a real product |
| 11 What to read | the budget; stale answers are withheld; private files | reading what the list names, keeping an answer | replayed on 29 past commits: 67% of the changed files named, 41% by a simple guess | whether a session reads less |
| 12 Time | reuse only on identical content, never for failures or high risk | following the advice | counted for the sessions of this kit | time saved in a product |
| 13 Long objectives | budget, stop conditions, proof that cannot get weaker without the owner | cutting good milestones | tests only | one objective over real weeks |
| 14 Between projects | off by default; names, places, code; the owner's yes | saying a lesson without its project | tests only | a lesson that helped elsewhere |
| 15 Self-evolution | the measure is fixed; the owner's yes; harm in one kind; series of failures end | finding the cause, writing the text | tests only | one change that was activated and watched |
| 16 Installation | conflicts, rollback only over unchanged files | - | throwaway projects | a stranger's first hour; Windows |

### Phase 26, what was tried
`research.mjs` studies the way of working, in the store of `evolve.mjs` and with the measures that exist: what each ability has shown (`self`), where it falls short (`gaps`), a question with 2 to 4 explanations that compete (`ask`, `plan`), versions measured against a fixed commit (`try`, `settle`), the lesson (`close`), where every change came from (`lineage`), and what speaks against the measures themselves (`trust`).

**The first question, on this repository.** The replay of past commits: the reading list names about 60% of the files that were changed, the files that change most would have been about 40%. Why not more? Three explanations and what would refute them were written before any version existed; the author had seen the replay. It was asked twice: first with an engine and a measure that the review then rejected, and again after their repair, with other cases held back. Measure of the second time: `self/reading.mjs`, 46 past commits, 26 for trying and 20 held back; the same version twice was equal, and a deliberate mistake fell from 0.60 to 0.06.

| Explanation | First, held back (24) | Second, for trying (26) | Second, held back (20) | Result |
|---|---|---|---|---|
| Files that change often go up | 0.612 -> 0.622 | 0.639 -> 0.634 | 0.538 -> 0.526 | no answer, 25 of 100 by chance |
| Files of past commits with the same rare words go up | 0.612 -> 0.647 | 0.639 -> 0.628 | 0.538 -> 0.542 | no answer, 50 of 100 by chance |
| What changed together counts double | 0.612 -> 0.592 | 0.639 -> 0.626 | 0.538 -> 0.510 | no answer, 25 of 100 by chance |

None was taken; the ranking is as it was. Both times it is the same commits in another order, so the second is a check of the engine and no independent evidence. So few cases show large effects only: "no gain that could be told from chance", not "these ideas are wrong". The lesson is kept as an observation of one project, and the next task on that file is shown it.

**What using it and the review found.** Using it: with explanations of ordinary length no question could be closed, and a measure waited for ever for its own child. The review by somebody who had not built it rejected the first version: a version could change the records its verdict rested on, read about the cases held back, run past the budget, and a run could start all of it. Repaired, with a test for each. It is still no sandbox.

| Part | Enforced | Instruction | In use | Not verified |
|---|---|---|---|---|
| What it knows of itself | "unproven" until there are enough tasks | - | its own records: nearly all abilities are unproven | whether the picture is right |
| Explanations that compete | at least two, different, each with what refutes it; the measure notices a planted mistake | honest explanations | one question | whether better questions come out |
| Trying versions | built on the fixed commit; measure and protected files untouched; the present version measured again beside it; cases held back; one settling each; a budget; not in a run | a measure that counts by itself | three explanations, twice | a change that was supported, taken and stayed |
| Estimates against results | a kind too often wrong is named at the start of a task | `--sure` | tests only | whether estimates get better |
| Ways of thinking, several measures at once, knowledge from other fields | - | part of an explanation, no mechanism of its own | never | everything |

A run started with "Improve your engineering intelligence for 3 hours." looks and asks, and changes no file: it may neither switch branches nor plan or measure versions. Whether a run may build and measure versions of the kit is for the owner to decide.

## Next
0. **Alone against together, larger.** The first comparison is above. Open: plans whose steps take an hour, and the coordinator's own tokens. Until then, agents stay the exception.
1. **Use it for real.** One batch in a real product with an owner, with at least one task that is hard enough to fail, so that another approach is needed. Compare its report with what the owner thinks of the changes.
2. **Measure.** A few fixed tasks in throwaway repositories with time, tokens and result, so that two versions of the kit, and each capability on and off, can be compared. Skill evals belong here: does a skill load when it should, and is the result better with it?
3. **Let it run by itself.** A periodic discovery run that reports only what is new and better than what is already on the list. The kit's own discovery put this first.

Older entries that wait for the measurements: model choice by kind of task, output filter on whole tasks, skills that hand over without loading twice.

## Rules for everything added
- It names the failure it prevents, its cost per use and how to remove it.
- It is measured before it is called an improvement.
- More freedom never removes a gate: access, secrets, deletion, publishing, spending and merging stay behind the guard or the owner.
- No paid service, dependency or background process without the owner's yes.

## What the kit found when it was used on itself
Installed into its own repository with `--self`; criteria, fixture and result are in `self/`, written before the run and closed to it. Pilot 1, 30 minutes allowed, 8 used, two tasks kept, no question to the owner:

| Criterion | Result |
|---|---|
| 1 The list of findings | **the same**: a reader who did not know the version found no entry worth an hour that also said what to do, in either |
| 2 What every session pays | the same, 7044 characters |
| 3 What stands in the way | the same: 28 of 432 real commands stopped |
| 4 Nothing broke | the tests of the start pass against the end |
| 5 The run | 2 tasks, 3 minutes each against 10 and 20 expected, 24176 tokens |

So the first self-improvement improved nothing that was measured. What it showed was worth more, and is repaired since:
- "Repaired again and again" and "changed together" were ten of eleven findings. Naming the function did not help, and once named the wrong one. They are no tasks any more, only places where a look starts.
- "Later" was accepted as the benefit of a task, and nobody ever asked again: `discover.mjs worth`.
- The best idea of the run was not taken, because 20 minutes were expected and 19 left, and it did not say so. It does now. That the expectation is far too high here is open: it needs more finished tasks.
- It refused to be installed here: `--self`. `/autopilot` was one of several entries: `/improve 3h`.
- A look at `core.hooksPath` was refused without naming the way that is allowed. The refusal names it now.

Open: the guard stops commands for words inside a file that is being written.
