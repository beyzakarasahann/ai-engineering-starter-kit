# Roadmap

Goal: a system that finds what needs improvement, forms its own tasks, chooses a strategy, does the work, checks the result and learns from failures, with as little human help as is safe.

A capability moves to "Available" when it is in `template/`, has a test that fails without it, and was seen working in a real session. Nothing under "Planned" exists in this repository yet.

## Available
Extracted from a system in use and made configurable: independent auditor, documentation maintenance, progressive disclosure, context forking, path-scoped rules, just-in-time retrieval, dynamic context injection, deterministic hooks, session continuity, batch workflow (0.1); hooks that follow the work into a worktree, conflict check between worktrees, file outlines, updates between versions (0.2). [README.md](README.md) says where each one is.

The live sessions so far were in the source system. The kit's own version is covered by tests, and its installation, an update from 0.1 to 0.2 and its removal were tried on a small throwaway project. Its hooks, agent and skills have not run in a live session there yet; that is the first thing to do next.

Left out on purpose, because it depends on one project's frameworks: comparing API contracts with the documents, choosing browser tests from a page map, import rules between folders. An adapter per framework could bring these back.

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

## Built in 0.3, not yet proven
In the component `intelligence`, off unless asked for. Each has tests. What is missing before it counts as available:

| Capability | Part | Missing |
|---|---|---|
| Continuous Codebase Hygiene | `hygiene.mjs` | findings that led to verified changes; a periodic run that nobody has to start |
| Advanced Reasoning | `hard-question`, `case.mjs` | hard questions with known answers, with and without it |
| Multi-Agent Reasoning | agent `advisor`, views in `case.mjs` | the same questions, with the cost; it stays limited to three advisers until that shows a gain |
| Evaluator-Optimizer Loops | `optimize`, `loop.mjs` | one real improvement |
| Quality Intelligence | `quality.mjs` | a second measurement after some weeks of work, to see whether the trend says something |
| Persistent Agent Memory | `memory.mjs` | a repeated mistake that was avoided because of a lesson |
| Self-Improving Workflows | `learn.mjs` | enough recorded runs; a failure that stopped after its remedy |
| Autonomous Planning | `plan-work`, `plan.mjs` | several plans, to see whether revisions become fewer |
| Proactive Opportunity Discovery | `improve-codebase`, `discover.mjs look` and `propose` | a live session that runs the new skill; an owner's answers to a real list: how many of the top entries are accepted? |
| Adaptive Discovery Strategies | `perspectives.mjs` | several projects of different kinds: were the chosen sides the right ones? |
| Opportunity Prioritization | `worth` in `backlog.mjs` | the same answers: does the owner agree with the order? The weights are a guess |
| Persistent Backlog, Duplicate Prevention | `backlog.mjs`, `.git/ai-kit-learning` | how often it refuses something that was new, or lets a repetition through |
| Task and Prompt Generation | `discover.mjs brief`, `prompt`, `next --json` | a generated task done by a session that knew nothing else |
| Recursive Development Engine (phase 2) | `autopilot`, `autopilot.mjs`, `limits.mjs` | a batch in a real product; a task in a live session that fails and is taken back; whether the next choices get better by what a run learned |
| Autonomy modes and limits (phase 2) | `autonomy`, the guard hook | a live session that runs into a limit; a batch in the mode `assisted` with an owner |

Known limits, for later: names are compared without understanding the language; the score in `discover.mjs` is an estimate and no measured benefit; the backlog does not leave its clone; commit subjects decide what counts as a repair.

Phase 1, proactive engineering intelligence, is the five rows from Proactive Opportunity Discovery to Task and Prompt Generation. Tried so far, by the session that wrote it: one look at this kit and one at a large foreign repository; four hand-written ideas for the kit, of which two were refused for the right reason.

Ideas taken from others, without their code: [claude-loop](https://github.com/sour4bh/claude-loop) (leave a side that yields nothing new), [claude-loop-engineering](https://github.com/iamarvindh/claude-loop-engineering) (what was handled or ruled out is not brought up again), [ECC](https://github.com/affaan-m/ECC) (the problem and its proof before the solution), [oh-my-claudecode](https://github.com/Yeachan-Heo/oh-my-claudecode) (criteria that an executor can check). Not taken: their loops, agent teams and state folders, which would be a second orchestration.

### Phase 2, tried once
A live session worked through a batch of two tasks on a throwaway clone of this kit: it looked, handed in its own findings, built, proved and committed both, and went from the first to the second without a question, in a little over two minutes, after having read the code in the first attempt. Both were real mistakes in this kit. Before that the first attempt had stopped at once, because a new session was taken for one that had found nothing; that is repaired. So are two faults the session reported: the engine took its own work for the owner's approval, and for a sign of an unstable project.

Seen only in tests with real scripts and repositories, not in a live session: revision, taking back, halt, the limits for time and lines, refused edits, continuation by the `Stop` hook, resuming in the middle of a task. The modes `discovery` and `assisted` too. Not seen at all: a compaction during a run, a change of the interface, a batch longer than two tasks.

Ideas taken from others, without their code: [autoresearch](https://github.com/uditgoenka/autoresearch) (a failed attempt is recorded and reversed by a commit), [ralph](https://github.com/snarktank/ralph) (the state is on disk, one task at a time), [claude-loop](https://github.com/sour4bh/claude-loop) (looks without a result end the run), [claude-loop-engineering](https://github.com/iamarvindh/claude-loop-engineering) (limits first, stuck work goes to a person), [oh-my-claudecode](https://github.com/Yeachan-Heo/oh-my-claudecode) (what failed before the task is not blamed on it). Not taken: endless loops from outside with permissions switched off.

Known limits: one run per clone at a time; a file written by a script is judged only at the end of its task; time is checked between steps; cost is not measured; an agent rates its own ideas, and only the proof is checked.

## Next
1. **Use it for real.** One batch in a real product with an owner, with at least one task that is hard enough to fail. Compare its report with what the owner thinks of the changes.
2. **Measure.** A few fixed tasks in throwaway repositories with time, tokens and result, so that two versions of the kit, and each capability on and off, can be compared. Skill evals belong here: does a skill load when it should, and is the result better with it?
3. **Let it run by itself.** A periodic discovery run that reports only what is new and better than what is already on the list. The kit's own discovery put this first.
4. **Take the backlog along.** Export and import of answers, for a new clone or a cloud session.

Older entries that wait for the measurements: model choice by kind of task, output filter on whole tasks, skills that hand over without loading twice.

## Rules for everything added
- It names the failure it prevents, its cost per use and how to remove it.
- It is measured before it is called an improvement.
- More freedom never removes a gate: access, secrets, deletion, publishing, spending and merging stay behind the guard or the owner.
- No paid service, dependency or background process without the owner's yes.
